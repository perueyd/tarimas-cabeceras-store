import { hasDB, redisCmd } from '../_store.js';
import { s } from '../_pricing.js';
import { checkAdminAuth } from '../_auth.js';
import { clientIp, rateLimitRequest } from '../_ratelimit.js';
import { listarTodasNormalizadas } from '../_ofertas-auto.js';
import { olvidarUsos } from '../_promo.js';

const KEY = 'ofertas:todas';

export async function listarOfertas() {
  if (!hasDB) return [];
  const data = await redisCmd(['GET', KEY]);
  if (!data.result) return [];
  try {
    const list = JSON.parse(data.result);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

async function guardarOfertas(list) {
  if (!hasDB) return false;
  await redisCmd(['SET', KEY, JSON.stringify(list)]);
  return true;
}

export default async function handler(req, res) {
  // Leer las ofertas es público: el checkout las necesita para mostrar los
  // descuentos, y solo son ofertas activas (nada sensible). Antes esta lectura
  // exigía clave de administrador, así que cada visita al checkout sumaba un
  // "intento fallido de clave" a la IP del cliente y terminaba bloqueando el
  // panel del dueño. Solo se devuelven las ofertas activas.
  if (req.method === 'GET') {
    if (await rateLimitRequest(`ofertas-get:${clientIp(req)}`, 120, 3600)) {
      return res.status(429).json({ error: 'Demasiadas consultas seguidas.' });
    }
    // Sin cabecera no se mira nada: cada visita al pago gastaba un comando de Upstash.
    const esAdmin = req.headers?.authorization ? (await checkAdminAuth(req)).ok : false;
    if (esAdmin) {
      // El panel edita solo su propia lista; no debe ver mezclada la otra.
      return res.status(200).json({ ofertas: await listarOfertas() });
    }
    // Al checkout se le entregan las ofertas AUTOMÁTICAS vigentes (de las dos
    // pantallas del panel) y ya normalizadas, exactamente las mismas que usará
    // el servidor para cobrar. Si aquí se devolviera otra lista, la pantalla
    // mostraría un precio y el cobro sería otro.
    //
    // Los CUPONES quedan fuera a propósito: son de tipo 'codigo' y llevan el
    // código dentro, así que devolverlos aquí equivalía a publicar todos los
    // cupones de la tienda — cualquiera podía leerlos abriendo esta dirección
    // y usarlos sin que se los dieras. El checkout no los necesita: cuando el
    // cliente escribe uno, se valida contra /api/promo.
    const todas = await listarTodasNormalizadas();
    const automaticas = todas.filter(
      (o) => o.activo !== false && ['flash-sale', 'cantidad', 'categoria'].includes(o.tipo)
    );
    return res.status(200).json({ ofertas: automaticas });
  }

  // Crear, modificar y borrar sigue siendo solo del dueño.
  const auth = await checkAdminAuth(req);
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error });

  if (!hasDB) {
    return res.status(501).json({
      error: 'Base de datos no conectada. Conecta la integración gratuita "Upstash Redis" en Vercel (Storage → Marketplace).',
    });
  }

  if (req.method === 'POST') {
    const body = req.body || {};
    const tipo = body.tipo || 'codigo';

    let oferta = {
      id: body.id || `oferta-${Date.now()}`,
      tipo,
      activo: body.activo !== false,
      creado: body.creado || new Date().toISOString(),
    };

    // Campos comunes
    if (body.valor !== undefined) oferta.valor = Number(body.valor) || 0;
    if (body.tipoDesc) oferta.tipoDesc = body.tipoDesc;
    if (body.vence) oferta.vence = body.vence;

    // Campos específicos por tipo
    if (tipo === 'codigo') {
      oferta.codigo = s(body.codigo, 30).toUpperCase();
      oferta.maxUsos = body.maxUsos ? parseInt(body.maxUsos) : null;
    } else if (tipo === 'cantidad') {
      oferta.cantidadMinima = Math.max(Number(body.cantidadMinima) || 2, 1);
    } else if (tipo === 'categoria') {
      oferta.categoria = body.categoria || '';
    } else if (tipo === 'regalo') {
      oferta.montoMinimo = Number(body.montoMinimo) || 0;
      oferta.montoRegalo = Number(body.montoRegalo) || 0;
    } else if (tipo === 'referido') {
      oferta.cantidadReferidos = Math.max(Number(body.cantidadReferidos) || 3, 1);
    } else if (tipo === 'mostrador') {
      oferta.textoMostrador = s(body.textoMostrador, 60) || '';
    }

    const list = await listarOfertas();
    const idx = list.findIndex((o) => o.id === oferta.id);
    // Los usos los cuenta el servidor al vender: se conserva el guardado. El
    // número que traía el navegador era viejo y, al corregir una letra, los
    // usos volvían atrás.
    oferta.usados = idx >= 0 ? list[idx].usados || 0 : 0;
    if (idx >= 0) list[idx] = oferta;
    else {
      if (oferta.codigo) await olvidarUsos(oferta.codigo);
      list.push(oferta);
    }

    await guardarOfertas(list);
    return res.status(200).json({ ok: true, ofertas: list });
  }

  if (req.method === 'DELETE') {
    const id = s(req.query.id, 50);
    if (!id) return res.status(400).json({ error: 'Falta el ID.' });
    const todas = await listarOfertas();
    const borrada = todas.find((o) => o.id === id);
    const list = todas.filter((o) => o.id !== id);
    await guardarOfertas(list);
    if (borrada?.codigo) await olvidarUsos(borrada.codigo);
    return res.status(200).json({ ok: true, ofertas: list });
  }

  return res.status(405).json({ error: 'Método no permitido' });
}
