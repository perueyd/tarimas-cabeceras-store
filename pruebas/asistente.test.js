// La llave del asistente (api/_auth.js → checkAsistenteAuth). Pedido del
// dueño, 08/12/2026: que el asistente de IA lea los errores y edite el
// catálogo sin que él tenga que hacerlo, pero sin darle su clave del panel.
//
// Fallos que evita:
//   · que esa llave abra lo que no debe: pedidos y datos de clientes, borrar,
//     la configuración (números de Yape y QR: desviaría el dinero), los
//     servicios o los aliados;
//   · que al editar un producto leído del catálogo PÚBLICO se borren los
//     costos de fabricación, que el público no recibe;
//   · que una llave corta, equivocada o sin configurar entre.
import test from 'node:test';
import assert from 'node:assert/strict';

const REDIS_URL = 'https://redis.prueba.local';
process.env.UPSTASH_REDIS_REST_URL = REDIS_URL;
process.env.UPSTASH_REDIS_REST_TOKEN = 'prueba';
process.env.ORDERS_ADMIN_KEY = 'clave-del-panel-de-prueba';
delete process.env.ALERTAS_URL;
delete process.env.SHEETS_WEBHOOK_URL;

const db = new Map();
globalThis.fetch = async (url, opts = {}) => {
  if (url !== REDIS_URL) return { ok: true, json: async () => ({}), text: async () => '' };
  const [cmd, key, ...args] = JSON.parse(opts.body);
  let result = null;
  switch (cmd) {
    case 'GET': result = db.get(key) ?? null; break;
    case 'MGET': result = [key, ...args].map((k) => db.get(k) ?? null); break;
    case 'SET': if (args.includes('NX') && db.has(key)) { result = null; break; } db.set(key, args[0]); result = 'OK'; break;
    case 'DEL': db.delete(key); result = 1; break;
    case 'INCR': { const n = Number(db.get(key) || 0) + 1; db.set(key, String(n)); result = n; break; }
    case 'EXPIRE': result = 1; break;
    case 'LPUSH': { const l = db.get(key) || []; l.unshift(...args); db.set(key, l); result = l.length; break; }
    case 'LTRIM': { const l = db.get(key) || []; db.set(key, l.slice(Number(args[0]), Number(args[1]) + 1)); result = 'OK'; break; }
    case 'LRANGE': result = (db.get(key) || []).slice(Number(args[0]), Number(args[1]) === -1 ? undefined : Number(args[1]) + 1); break;
    default: result = null;
  }
  return { ok: true, json: async () => ({ result }) };
};

const { default: catalogo } = await import('../api/catalog.js');
const { default: rutaErrores } = await import('../api/_rutas/errores.js');
const { default: pedidos } = await import('../api/orders.js');

const LLAVE = 'asistente-larga-de-prueba-1234567890';
const MUEBLE = { id: 'milan', name: 'MILÁN', category: 'cabeceras', sizePricing: { '2plazas': 200 }, costoPorMedida: { '2plazas': 90 } };

function tienda() {
  db.clear();
  db.set('catalog:products', JSON.stringify([MUEBLE]));
}

let ip = 0;
async function llamar(manejador, method, { query = {}, body, llave = LLAVE, admin = false } = {}) {
  const res = { codigo: 0, cuerpo: null, status(c) { this.codigo = c; return this; }, json(x) { this.cuerpo = x; return this; } };
  ip += 1;
  const headers = { 'x-real-ip': `10.2.0.${ip}` };
  if (admin) headers.authorization = 'Bearer clave-del-panel-de-prueba';
  else if (llave) headers['x-asistente-key'] = llave;
  await manejador({ method, query, body, headers, socket: {} }, res);
  return res;
}
const productos = () => JSON.parse(db.get('catalog:products'));

test('lee los errores, pero no puede vaciarlos', async () => {
  process.env.CLAVE_ASISTENTE = LLAVE;
  const r = await llamar(rutaErrores, 'GET');
  assert.equal(r.codigo, 200);
  assert.ok(Array.isArray(r.cuerpo.errores));
  assert.equal((await llamar(rutaErrores, 'DELETE')).codigo, 401);
});

test('oculta un producto y cambia su precio sin borrar los costos', async () => {
  process.env.CLAVE_ASISTENTE = LLAVE;
  tienda();
  // Lo que el asistente ve: el catálogo público, sin costoPorMedida.
  const r = await llamar(catalogo, 'POST', {
    query: { resource: 'product' },
    body: { id: 'milan', name: 'MILÁN', category: 'cabeceras', sizePricing: { '2plazas': 220 }, oculto: true },
  });
  assert.equal(r.codigo, 200, JSON.stringify(r.cuerpo));
  const [p] = productos();
  assert.equal(p.oculto, true);
  assert.equal(p.sizePricing['2plazas'], 220);
  assert.deepEqual(p.costoPorMedida, { '2plazas': 90 }, 'los costos siguen ahí');
});

test('no borra, no toca pagos ni configuración, servicios ni aliados', async () => {
  process.env.CLAVE_ASISTENTE = LLAVE;
  tienda();
  assert.equal((await llamar(catalogo, 'DELETE', { query: { resource: 'product', id: 'milan' } })).codigo, 403);
  assert.equal(productos().length, 1, 'el producto sigue');
  for (const resource of ['config', 'service', 'project', 'partner']) {
    const r = await llamar(catalogo, 'POST', { query: { resource }, body: { id: 'x', yape: '999999999' } });
    assert.equal(r.codigo, 403, resource);
  }
  const servicio = await llamar(catalogo, 'POST', { query: { resource: 'product' }, body: { id: 'servicio-plan', name: 'x', esServicio: true } });
  assert.equal(servicio.codigo, 403);
});

test('no abre pedidos ni datos de clientes', async () => {
  process.env.CLAVE_ASISTENTE = LLAVE;
  const r = await llamar(pedidos, 'GET');
  assert.equal(r.codigo, 401);
});

test('una llave equivocada, corta o sin configurar no entra', async () => {
  process.env.CLAVE_ASISTENTE = LLAVE;
  assert.equal((await llamar(rutaErrores, 'GET', { llave: 'otra-cosa' })).codigo, 401);
  assert.equal((await llamar(rutaErrores, 'GET', { llave: '' })).codigo, 401);
  process.env.CLAVE_ASISTENTE = 'corta';
  assert.equal((await llamar(rutaErrores, 'GET', { llave: 'corta' })).codigo, 401);
  delete process.env.CLAVE_ASISTENTE;
  assert.equal((await llamar(catalogo, 'POST', { query: { resource: 'product' }, body: MUEBLE, llave: 'x'.repeat(30) })).codigo, 401);
});

test('el dueño sigue pudiendo todo con la clave del panel', async () => {
  tienda();
  assert.equal((await llamar(rutaErrores, 'DELETE', { admin: true })).codigo, 200);
  assert.equal((await llamar(catalogo, 'DELETE', { query: { resource: 'product', id: 'milan' }, admin: true })).codigo, 200);
});
