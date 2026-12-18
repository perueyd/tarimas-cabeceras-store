// Franja de anuncio (src/lib/anuncio.js), pedido del dueño 17/12/2026.
//
// El fallo que evita: una cinta que promete «aceptamos tarjeta» con el pago
// con tarjeta apagado en el panel. Ya pasó con el pie de página y las
// preguntas frecuentes (19/11/2026), y prometer un medio de pago que no
// existe es publicidad engañosa (Ley 29571).

import test from 'node:test';
import assert from 'node:assert/strict';
import { anuncioParaMostrar, destinoDe, mostrarFranja, MENSAJES_DE_FABRICA, LARGO_MAXIMO } from '../src/lib/anuncio.js';
import { textoDeCuotas } from '../src/lib/mediosCulqi.js';

const conWhatsApp = { contacto: { whatsapp: '51 951 278 010' } };

test('sin tocar nada, sale con los mensajes de fábrica y abre WhatsApp', () => {
  const a = anuncioParaMostrar(conWhatsApp);
  assert.deepEqual(a.mensajes, MENSAJES_DE_FABRICA);
  assert.equal(a.destinos.length, a.mensajes.length);
  assert.match(a.destinos[2].href, /^https:\/\/wa\.me\/51951278010\?text=/);
});

test('con la tarjeta apagada no promete tarjeta ni cuotas', () => {
  const a = anuncioParaMostrar({ ...conWhatsApp, paymentMethods: { culqi: false } });
  for (const m of a.mensajes) assert.doesNotMatch(m, /tarjeta|cuota/i, m);
  assert.ok(a.mensajes.some((m) => /link de pago/.test(m)));
});

test('apagada o sin mensajes no se pinta', () => {
  assert.equal(anuncioParaMostrar({ landing: { anuncio: { activo: false } } }), null);
  assert.equal(anuncioParaMostrar({ landing: { anuncio: { mensajes: ['', '  '] } } }), null);
});

test('limpia los mensajes del dueño y corta los muy largos', () => {
  const a = anuncioParaMostrar({ landing: { anuncio: { mensajes: ['  Hola  ', '', 'x'.repeat(200)], whatsapp: false } } });
  assert.deepEqual(a.mensajes, ['Hola', 'x'.repeat(LARGO_MAXIMO)]);
  assert.deepEqual(a.destinos, [null, null]);
});

test('no sale en el panel, el taller ni la constancia', () => {
  for (const p of ['/', '/tienda', '/producto/milan', '/checkout']) assert.equal(mostrarFranja(p), true, p);
  for (const p of ['/panel', '/taller', '/constancia']) assert.equal(mostrarFranja(p), false, p);
});

// Pedido del dueño (17/12/2026): cada mensaje lleva a su sitio. El fallo que
// evita: «Paga en cuotas» abría WhatsApp pidiendo un link de pago, y un aviso
// de productos nuevos mandaba al dueño un mensaje sobre otra cosa.
test('cada mensaje de la franja lleva a su propio sitio', () => {
  const n = '51951278010';
  assert.deepEqual(destinoDe('💳 Aceptamos tarjetas de crédito y débito', n), { href: '/tienda', interno: true, accion: 'Ver productos' });
  assert.equal(destinoDe('📆 Paga en cuotas o con Cuotéalo BCP', '').href, '/tienda');
  const link = destinoDe('🔗 ¿Prefieres link de pago? Pídelo por WhatsApp', n);
  assert.match(decodeURIComponent(link.href), /quiero pagar mi pedido con link de pago/);
  const nuevo = destinoDe('🔐 Nuevo: chapas y cerraduras', n);
  assert.match(decodeURIComponent(nuevo.href), /vi en su página: «Nuevo: chapas y cerraduras»/);
  assert.equal(destinoDe('🔐 Nuevo: chapas y cerraduras', ''), null);
});

// «Págalo en cuotas» junto al precio: solo con la tarjeta encendida (Ley 29571)
// y Cuotéalo solo desde su mínimo de S/ 100.
test('la línea de cuotas de la ficha no promete lo que el pago no tiene', () => {
  assert.equal(textoDeCuotas(false, 500), '');
  assert.equal(textoDeCuotas(true, 0), '');
  assert.equal(textoDeCuotas(true, 99), '', 'por debajo del mínimo de Cuotéalo no hay cuotas en la web');
  assert.match(textoDeCuotas(true, 100), /Cuotéalo BCP/);
});

// Logos de medios de pago (pedido del dueño, 18/12/2026, con su Culqi Full).
// El fallo que evita: enseñar Visa o Apple Pay como si se pagara así en la
// web cuando la tarjeta está apagada, o cuando solo se puede por link de pago.
test('logos de pago: cada grupo solo si esa forma de pago está encendida', async () => {
  const { mediosAceptados } = await import('../src/lib/mediosAceptados.js');
  const todo = mediosAceptados({ paymentMethods: { culqi: true, yape: true, plin: false, linkPago: true } }, []);
  assert.deepEqual(todo.map((g) => g.titulo), ['En la web (desde S/ 100)', 'Directo a nuestra cuenta', 'Con link de pago por WhatsApp']);
  // En la web Culqi solo cobra Cuotéalo (18/12/2026): ni tarjeta ni Apple Pay.
  assert.deepEqual(todo[0].marcas, ['Cuotéalo BCP']);
  assert.ok(todo[2].marcas.includes('Visa') && todo[2].marcas.includes('Apple Pay'));
  assert.ok(!todo[1].marcas.includes('Plin'), 'Plin apagado no se enseña');
  assert.ok(!todo[1].marcas.includes('Contra entrega'), 'sin productos marcados no se ofrece contra entrega');
  const sinLink = mediosAceptados({ paymentMethods: { culqi: false, linkPago: false } }, []);
  assert.ok(!sinLink.some((g) => g.marcas.includes('Visa')), 'sin link de pago no hay tarjeta');
});

test('franja: la guardada igual a la de fábrica anterior recibe los mensajes nuevos', () => {
  const anteriores = ['💳 Aceptamos tarjetas de crédito y débito', '📆 Paga en cuotas o con Cuotéalo BCP', '🔗 ¿Prefieres link de pago? Pídelo por WhatsApp'];
  assert.deepEqual(anuncioParaMostrar({ landing: { anuncio: { mensajes: anteriores } } }).mensajes, MENSAJES_DE_FABRICA);
  // La que el dueño cambió se respeta.
  assert.deepEqual(anuncioParaMostrar({ landing: { anuncio: { mensajes: ['Hola'] } } }).mensajes, ['Hola']);
  for (const m of MENSAJES_DE_FABRICA) assert.ok(m.length <= LARGO_MAXIMO, m);
});

test('franja: sin Culqi no ofrece cuotas; sin link de pago no ofrece tarjeta', () => {
  const sinCulqi = anuncioParaMostrar({ paymentMethods: { culqi: false } }).mensajes;
  for (const m of sinCulqi) assert.doesNotMatch(m, /cuota/i, m);
  assert.ok(sinCulqi.some((m) => /Visa/.test(m)), 'la tarjeta va por el link de pago, no por la web');
  const sinLink = anuncioParaMostrar({ paymentMethods: { linkPago: false } }).mensajes;
  for (const m of sinLink) assert.doesNotMatch(m, /link de pago|visa|apple pay/i, m);
});
