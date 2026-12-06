// Catálogo editable: vive en Redis (Upstash) y se puede modificar desde el
// panel /panel → "Editar página", sin tocar código ni hacer deploy.
// Si Redis no tiene datos todavía (o no está conectado), se usa el catálogo
// estático de src/data/catalog.js como respaldo — la tienda nunca se rompe.
import { hasDB, redisCmd } from './_store.js';
import { respaldar } from './_respaldos.js';
import { categories, colors, partners, products, projects, services, showcase, sizes, storeConfig } from '../src/data/catalog.js';
import { sincronizarProductos } from '../src/lib/servicios.js';
import { liveParaElMenu } from '../src/lib/live.js';

const KEYS = {
  products: 'catalog:products',
  categories: 'catalog:categories',
  colors: 'catalog:colors',
  sizes: 'catalog:sizes',
  showcase: 'catalog:showcase',
  config: 'catalog:config',
  // Servicios (planes) y portafolio (proyectos realizados). Listas aparte de
  // los productos: un servicio no tiene tallas ni colores.
  services: 'catalog:services',
  projects: 'catalog:projects',
  // Profesionales externos que venden a través de la tienda.
  partners: 'catalog:partners',
};

// Distingue "la base dice que no hay nada" de "la base no respondió".
// Confundirlas era capaz de borrar el catálogo entero: si Redis fallaba un
// instante, getCatalog devolvía el catálogo DE FÁBRICA (4 productos de
// ejemplo), y la siguiente edición desde el panel guardaba esos 4 encima de
// los 33 reales, sin vuelta atrás.
const FALLO = Symbol('fallo-al-leer');

async function setJSON(key, value) {
  if (!hasDB) return false;
  await redisCmd(['SET', key, JSON.stringify(value)]);
  return true;
}

// `paraEditar: true` cuando lo que sigue es GUARDAR. En ese caso, si la base
// no respondió se lanza un error en vez de devolver el catálogo de fábrica:
// es preferible que el panel diga "no se pudo guardar" a que borre la tienda.
// Todas las partes del catálogo, en una sola petición a Redis.
//
// Antes eran seis GET sueltos, así que CADA visita a la tienda gastaba seis
// comandos del plan gratuito de Upstash (500.000 al mes). Con MGET es uno:
// el mismo dato por la sexta parte de cuota, y además una sola ida y vuelta
// por la red en vez de seis, que se nota en lo que tarda en aparecer el
// catálogo.
//
// No se cachea la respuesta en el CDN a propósito: la misma dirección devuelve
// el catálogo COMPLETO cuando lleva la clave de administrador, y una caché
// compartida podría acabar sirviéndole a un cliente la respuesta del panel,
// con los tokens de integraciones dentro.
const ORDEN = ['products', 'categories', 'colors', 'sizes', 'showcase', 'config', 'services', 'projects', 'partners'];

// La configuración del live (la escribe api/_rutas/live.js). No es parte del
// catálogo ni de sus copias, pero se lee en el MISMO MGET para que el menú
// sepa si enseñar «🔴 En vivo»: pedirla aparte costaría un comando más de
// Upstash en cada visita.
export const CLAVE_LIVE = 'live:config';

// Un dato dañado NO es lo mismo que «no hay nada»: si se tomara por vacío, la
// siguiente edición guardaría el catálogo de fábrica (4 productos de ejemplo)
// encima del real. Por eso devuelve FALLO, igual que cuando Redis no responde.
function leerJson(crudo, { lista = false } = {}) {
  if (crudo == null) return null;
  try {
    const valor = JSON.parse(crudo) ?? null;
    if (lista && valor !== null && !Array.isArray(valor)) return FALLO;
    return valor;
  } catch {
    return FALLO;
  }
}

async function leerTodo() {
  if (!hasDB) return { partes: ORDEN.map(() => null), live: null };
  try {
    const data = await redisCmd(['MGET', ...ORDEN.map((k) => KEYS[k]), CLAVE_LIVE]);
    const valores = Array.isArray(data?.result) ? data.result : [];
    const live = leerJson(valores[ORDEN.length]);
    return {
      partes: ORDEN.map((parte, i) => leerJson(valores[i], { lista: parte !== 'config' })),
      live: live === FALLO ? null : live,
    };
  } catch (err) {
    console.error('No se pudo leer el catálogo de Redis:', err?.message);
    // Un fallo de lectura es distinto de "no hay nada": si se confundieran,
    // la siguiente escritura guardaría el catálogo de fábrica encima del real.
    return { partes: ORDEN.map(() => FALLO), live: null };
  }
}

export async function getCatalog({ paraEditar = false } = {}) {
  const { partes: leidos, live } = await leerTodo();

  if (paraEditar && leidos.some((x) => x === FALLO)) {
    throw new Error(
      'No se pudo leer el catálogo de la base de datos. No se guardó nada para no perder tus productos. Intenta de nuevo en un momento.'
    );
  }

  // Para MOSTRAR la tienda sí se usa el catálogo de fábrica si la base falla:
  // una tienda con productos de ejemplo es mejor que una página rota.
  const [dbProducts, dbCategories, dbColors, dbSizes, dbShowcase, dbConfig, dbServices, dbProjects, dbPartners] = leidos.map(
    (x) => (x === FALLO ? null : x)
  );

  return {
    products: dbProducts ?? products,
    categories: dbCategories ?? categories,
    colors: dbColors ?? colors,
    sizes: dbSizes ?? sizes,
    showcase: dbShowcase ?? showcase,
    // «contacto» se mezcla por dentro: el guardado trae solo los datos que
    // existían cuando se guardó, y sin esto un dato nuevo de fábrica (como el
    // correo de ventas corporativas) no aparecía hasta volver a guardar en el panel.
    storeConfig: dbConfig
      ? { ...storeConfig, ...dbConfig, contacto: { ...storeConfig.contacto, ...(dbConfig.contacto || {}) } }
      : storeConfig,
    services: dbServices ?? services,
    projects: dbProjects ?? projects,
    partners: dbPartners ?? partners,
    live: liveParaElMenu(live),
  };
}

const LIST_RESOURCES = {
  product: 'products',
  category: 'categories',
  color: 'colors',
  size: 'sizes',
  showcase: 'showcase',
  service: 'services',
  project: 'projects',
  partner: 'partners',
};

export function listKeyFor(resource) {
  return LIST_RESOURCES[resource] || null;
}

export async function saveList(resourceKey, list) {
  await setJSON(KEYS[resourceKey], list);
}

export async function saveConfig(config) {
  await setJSON(KEYS.config, config);
}

// Úsalo SIEMPRE antes de guardar, en lugar de getCatalog({ paraEditar: true }).
// Hace dos cosas en el orden correcto: lee el catálogo (y lanza si la base no
// respondió, para no guardar encima de nada) y guarda una copia de seguridad de
// cómo estaba ANTES del cambio. Ese orden importa: si la edición que viene a
// continuación destruye algo, la copia ya tiene la versión buena.
export async function getCatalogParaEditar() {
  const catalog = await getCatalog({ paraEditar: true });
  await respaldar(catalog);
  return catalog;
}

// Devuelve el catálogo a como estaba en una copia de seguridad.
//
// Solo escribe las partes que la copia realmente trae: una copia vieja a la que
// le falte una lista nueva no debe dejar esa lista en blanco. Y si no trae
// productos, no se restaura nada — sería cambiar una tienda viva por una vacía.
export async function restaurarCatalogo(foto) {
  if (!foto || !Array.isArray(foto.products) || foto.products.length === 0) {
    throw new Error('Esa copia no tiene productos. No se restauró nada.');
  }

  // Antes de pisar lo que hay, se guarda una copia del estado actual: si el
  // dueño restaura por error, lo de ahora tampoco se pierde.
  await respaldar(await getCatalog({ paraEditar: true }), { forzar: true });

  // Las listas se llaman igual en la copia y en la base.
  for (const parte of Object.values(LIST_RESOURCES)) {
    if (Array.isArray(foto[parte])) await saveList(parte, foto[parte]);
  }
  if (foto.storeConfig && typeof foto.storeConfig === 'object') {
    await saveConfig(foto.storeConfig);
  }

  // Una copia anterior a la sección de servicios trae productos pero no
  // planes: los planes de hoy se quedan, y sus productos de cobro (que no
  // estaban en la copia) habrían desaparecido. Se vuelven a dejar de acuerdo.
  const restaurado = await getCatalog({ paraEditar: true });
  const alDia = sincronizarProductos(restaurado.products, restaurado.services);
  if (alDia.cambio) await saveList('products', alDia.products);

  return getCatalog();
}
