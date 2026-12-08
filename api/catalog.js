import { getCatalog, getCatalogParaEditar, listKeyFor, saveConfig, saveList } from './_catalog.js';
import { hasDB } from './_store.js';
import { s } from './_pricing.js';
import { checkAdminAuth, checkAsistenteAuth } from './_auth.js';
import { aliadoPublico, limpiarAliado, limpiarPlan, limpiarProyecto, sincronizarProductos } from '../src/lib/servicios.js';

// GET     -> catálogo completo (público, lo usa la tienda para mostrarse).
// POST    -> Authorization: Bearer <admin>, ?resource=product|category|color|size|showcase|service|project|partner   body: el objeto (crea o edita por id)
//         -> ?resource=config                                                                body: cambios parciales de storeConfig
// DELETE  -> Authorization: Bearer <admin>, ?resource=product|category|color|size|showcase|service|project&id=xxx
// Partes de la configuración que NO pueden salir a la web pública.
//
// /api/catalog es público (la tienda lo necesita para pintarse), y devolvía el
// storeConfig ENTERO. Pero ahí dentro se guardan los tokens de Instagram,
// TikTok, Google Ads, Mailchimp y el webhook de Slack que se escriben desde
// "Integraciones": cualquiera que abriera esa dirección se los llevaba. Hoy no
// hay ninguno configurado, así que no se ha filtrado nada — pero en cuanto se
// conectara la primera red social quedarían a la vista.
//
// También se oculta el correo del dueño, que solo servía para recibir spam.
const PRIVADO = ['integrations', 'ownerEmail'];

// Campos de cada PRODUCTO que tampoco pueden salir a la web.
//
// `costo` y `costoPorMedida` son lo que al dueño le cuesta fabricar cada
// mueble. Alimentan el margen de la pestaña "Impuestos y margen" y NO son
// asunto de nadie más: con ese dato cualquier competidor sabría exactamente
// cuánto gana por pieza y podría ponerle precio justo por debajo.
//
// Cuando se añadió el campo, el filtro de abajo solo limpiaba la
// configuración de la tienda, así que los costos habrían viajado al navegador
// de cada visitante. No llegó a pasar porque todavía no había ninguno puesto.
const PRIVADO_PRODUCTO = ['costo', 'costoPorMedida'];

// Lo que puede cambiar la llave del asistente (ver checkAsistenteAuth en
// api/_auth.js): solo crear o editar estas listas, nunca borrar. Fuera
// quedan la configuración (ahí están los números de Yape y los QR: cambiarlos
// desviaría el dinero), los servicios (crean productos de cobro), los aliados
// (guardan teléfonos y comisiones) y las integraciones.
const PERMITIDO_ASISTENTE = new Set(['product', 'category', 'color', 'size', 'showcase']);

// Los planes de servicio y los proyectos del portafolio se guardan con una
// forma fija y revisada. El resto del catálogo se guarda tal como llega del
// panel (así nació), pero estas dos listas son nuevas y de ellas sale un
// precio que se cobra: mejor que el servidor no dependa de que el panel haya
// validado bien.
const LIMPIAR = { service: limpiarPlan, project: limpiarProyecto, partner: limpiarAliado };

// Un plan de precio fijo se cobra con un producto oculto. Cada vez que
// cambian los planes se deja la lista de productos de acuerdo con ellos.
// Solo escribe si de verdad hay algo que cambiar: la lista de productos es lo
// más valioso de la tienda y no se toca sin motivo.
async function ponerAlDiaProductosDeServicios(productos, planes) {
  const { products, cambio } = sincronizarProductos(productos, planes);
  if (cambio) await saveList('products', products);
}

function sinCampos(objeto, campos) {
  const limpio = {};
  for (const [k, v] of Object.entries(objeto || {})) {
    if (!campos.includes(k)) limpio[k] = v;
  }
  return limpio;
}

function soloPublico(catalog) {
  return {
    ...catalog,
    storeConfig: sinCampos(catalog.storeConfig, PRIVADO),
    // De cada aliado solo sale lo que el dueño quiso mostrar. Su teléfono, su
    // comisión y las notas son del dueño; y si eligió no nombrarlo, tampoco
    // sale su nombre.
    partners: (catalog.partners || []).map(aliadoPublico),
    products: (catalog.products || []).map((p) => sinCampos(p, PRIVADO_PRODUCTO)),
  };
}

export default async function handler(req, res) {
  if (req.method === 'GET') {
    const catalog = await getCatalog();
    // El panel (con clave) sí necesita la configuración completa para editarla.
    // Sin cabecera no se comprueba nada: cada visita gastaba un comando más
    // de Upstash solo para mirar el límite de intentos de una clave que no traía.
    const auth = req.headers?.authorization ? await checkAdminAuth(req) : { ok: false };
    return res.status(200).json(auth.ok ? catalog : soloPublico(catalog));
  }

  const auth = await checkAsistenteAuth(req);
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
  if (!hasDB) {
    return res.status(501).json({
      error: 'Base de datos no conectada. Conecta la integración gratuita "Upstash Redis" en Vercel (Storage → Marketplace) para poder editar el catálogo desde aquí.',
    });
  }

  const resource = s(req.query.resource, 20);
  if (auth.soloAsistente) {
    const idPedido = s(req.body?.id, 60);
    const permitido = req.method === 'POST' && PERMITIDO_ASISTENTE.has(resource)
      // Los productos con los que se cobran los planes de servicio se
      // mantienen solos desde su plan: el asistente no los toca.
      && !(resource === 'product' && (req.body?.esServicio || idPedido.startsWith('servicio-')));
    if (!permitido) {
      return res.status(403).json({ error: 'La llave del asistente no puede hacer este cambio. Hazlo desde tu panel.' });
    }
  }

  // Todo lo que escribe va dentro de este try. Si la base no responde,
  // getCatalogParaEditar() lanza y aquí se convierte en un aviso
  // legible en vez de un 500 mudo — y sobre todo, no se guarda nada.
  try {
  if (req.method === 'POST') {
    if (resource === 'config') {
      const cambios = req.body || {};
      const catalog = await getCatalogParaEditar();
      const merged = { ...catalog.storeConfig, ...cambios };
      await saveConfig(merged);
      return res.status(200).json({ ok: true, storeConfig: merged });
    }

    const listKey = listKeyFor(resource);
    if (!listKey) return res.status(400).json({ error: 'Recurso inválido (product, category, color, size, showcase, service, project, partner o config).' });

    // Reordenar: el body trae { ids: [...] } con el nuevo orden. No cambia los
    // datos de cada elemento, solo su posición (el orden del array = orden en
    // la tienda). Los ids desconocidos se ignoran y los que falten se dejan al
    // final, para no perder ningún elemento por un desajuste.
    if (s(req.query.action, 20) === 'reorder') {
      const catalog = await getCatalogParaEditar();
      const actual = catalog[listKey] || [];
      const orden = Array.isArray(req.body?.ids) ? req.body.ids : [];
      const porId = new Map(actual.map((x) => [x.id, x]));
      const reordenado = [];
      for (const id of orden) {
        if (porId.has(id)) { reordenado.push(porId.get(id)); porId.delete(id); }
      }
      for (const restante of porId.values()) reordenado.push(restante); // los no listados, al final
      await saveList(listKey, reordenado);
      return res.status(200).json({ ok: true, [listKey]: reordenado });
    }

    let item = req.body;
    const id = s(item?.id, 60).trim();
    // El asistente lee el catálogo PÚBLICO, que no trae los costos de
    // fabricación. Si guardara tal cual, borraría esos costos sin querer:
    // por eso lo que no manda se conserva de lo que ya estaba guardado.
    if (auth.soloAsistente && id) {
      const previo = (await getCatalogParaEditar())[listKeyFor(resource)]?.find((x) => x.id === id);
      if (previo?.esServicio) return res.status(403).json({ error: 'La llave del asistente no puede hacer este cambio. Hazlo desde tu panel.' });
      if (previo) item = { ...previo, ...item };
    }
    if (!id) return res.status(400).json({ error: 'Falta el id del elemento.' });

    const revisado = LIMPIAR[resource] ? LIMPIAR[resource]({ ...item, id }) : { item: { ...item, id } };
    if (revisado.error) return res.status(400).json({ error: revisado.error });
    const clean = revisado.item;

    const catalog = await getCatalogParaEditar();
    const list = [...catalog[listKey]];
    const idx = list.findIndex((x) => x.id === clean.id);
    if (idx >= 0) list[idx] = clean;
    else list.push(clean);

    await saveList(listKey, list);
    if (listKey === 'services') await ponerAlDiaProductosDeServicios(catalog.products, list);
    return res.status(200).json({ ok: true, [listKey]: list });
  }

  if (req.method === 'DELETE') {
    const listKey = listKeyFor(resource);
    if (!listKey) return res.status(400).json({ error: 'Recurso inválido.' });
    const id = s(req.query.id, 60);
    if (!id) return res.status(400).json({ error: 'Falta el id.' });

    const catalog = await getCatalogParaEditar();
    const list = catalog[listKey].filter((x) => x.id !== id);
    await saveList(listKey, list);
    if (listKey === 'services') await ponerAlDiaProductosDeServicios(catalog.products, list);
    return res.status(200).json({ ok: true, [listKey]: list });
  }

  return res.status(405).json({ error: 'Método no permitido' });
  } catch (err) {
    console.error('catalog:', err?.message);
    return res.status(503).json({ error: err?.message || 'No se pudo guardar. Intenta de nuevo.' });
  }
}
