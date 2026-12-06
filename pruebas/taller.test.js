// «Pedidos por hacer» (/taller), pedido del dueño 06/12/2026: los pendientes
// sin la clave del panel. Lo que evitan estas pruebas: que por ese enlace salga
// un dato personal (nombre, teléfono, dirección, DNI, correo, observaciones) o
// el monto; que funcione sin enlace o con uno viejo; y que alguien sin la clave
// del panel pueda crear un enlace.
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.UPSTASH_REDIS_REST_URL = 'https://redis.prueba.local';
process.env.UPSTASH_REDIS_REST_TOKEN = 'prueba';
process.env.ORDERS_ADMIN_KEY = 'clave-admin-de-prueba';

const db = new Map();
globalThis.fetch = async (url, opts = {}) => {
  const [cmd, key, ...args] = JSON.parse(opts.body);
  let result = null;
  if (cmd === 'GET') result = db.get(key) ?? null;
  else if (cmd === 'SET') { db.set(key, args[0]); result = 'OK'; }
  else if (cmd === 'LRANGE') result = db.get(key) || [];
  else if (cmd === 'INCR') { const n = Number(db.get(key) || 0) + 1; db.set(key, String(n)); result = n; }
  else if (cmd === 'EXPIRE') result = 1;
  return { ok: true, json: async () => ({ result }) };
};

const { default: handler, distritoDe } = await import('../api/_rutas/taller.js');

const PERSONAL = { nombre: 'Rosa Quispe', telefono: '987654321', email: 'rosa@correo.pe', docNumero: '45678912', observaciones: 'llamar a mi hijo 912345678' };
let n = 0;
const pedido = (estado, extra = {}) => JSON.stringify({
  code: `CA-SECRETO12${n++}`, estado, monto: 349, fecha: '2026-12-06T10:00:00Z', entrega: '2026-12-10 · Tarde (2:00 p.m. – 6:00 p.m.)',
  direccion: 'Jr. Las Flores 456, Santiago De Surco (Ref: puerta verde)', zona: 'Lima Metropolitana',
  items: [{ productId: 'milan', productName: 'MILÁN', qty: 1, sizeId: 'queen', colorId: 'gris', unitPrice: 349, opciones: [{ label: 'Tela', valor: 'Terciopelo' }] }],
  ...PERSONAL, ...extra,
});

function llamar(method, { query = {}, admin = false } = {}) {
  const req = { method, query, body: {}, headers: admin ? { authorization: 'Bearer clave-admin-de-prueba' } : {}, socket: { remoteAddress: '1.2.3.4' } };
  const res = { statusCode: 200, cuerpo: null, status(c) { this.statusCode = c; return this; }, json(b) { this.cuerpo = b; return this; }, setHeader() {} };
  return Promise.resolve(handler(req, res)).then(() => res);
}

test('el distrito sale del final de la dirección, nunca la calle', () => {
  assert.equal(distritoDe('Jr. Las Flores 456, Santiago De Surco (Ref: puerta verde)'), 'Santiago De Surco');
  assert.equal(distritoDe('', 'Lima Metropolitana'), 'Lima Metropolitana');
});

test('solo el dueño crea el enlace, y sin enlace válido no se ve nada', async () => {
  db.clear();
  db.set('pedidos', [pedido('Pagado')]);
  assert.equal((await llamar('POST')).statusCode, 401);
  assert.equal((await llamar('GET')).statusCode, 403);
  assert.equal((await llamar('GET', { query: { k: 'inventado-inventado-inventado' } })).statusCode, 403);
});

test('con el enlace se ven los pendientes, sin ningún dato personal ni monto', async () => {
  db.clear();
  db.set('pedidos', [pedido('Pagado'), pedido('Pago por verificar'), pedido('Entregado'), pedido('Cancelado')]);
  const { cuerpo } = await llamar('POST', { admin: true });
  const r = await llamar('GET', { query: { k: cuerpo.clave } });
  assert.equal(r.statusCode, 200);
  assert.equal(r.cuerpo.pendientes.length, 2, 'ni entregados ni cancelados');
  const texto = JSON.stringify(r.cuerpo);
  for (const valor of [...Object.values(PERSONAL), 'Las Flores', 'puerta verde', 'CA-SECRETO', '349']) {
    assert.ok(!texto.includes(valor), `se filtra «${valor}»`);
  }
  assert.equal(r.cuerpo.pendientes[0].distrito, 'Santiago De Surco');
  assert.deepEqual(Object.keys(r.cuerpo.pendientes[0]).sort(), ['distrito', 'entrega', 'estado', 'fecha', 'items']);
});

test('al crear un enlace nuevo, el anterior deja de funcionar', async () => {
  db.clear();
  db.set('pedidos', [pedido('Pagado')]);
  const viejo = (await llamar('POST', { admin: true })).cuerpo.clave;
  const nuevo = (await llamar('POST', { admin: true })).cuerpo.clave;
  assert.equal((await llamar('GET', { query: { k: viejo } })).statusCode, 403);
  assert.equal((await llamar('GET', { query: { k: nuevo } })).statusCode, 200);
  assert.ok(!String(db.get('taller:enlace')).includes(nuevo), 'en la base solo queda la huella, no el enlace');
});
