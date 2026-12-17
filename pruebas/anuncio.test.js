// Franja de anuncio (src/lib/anuncio.js), pedido del dueño 17/12/2026.
//
// El fallo que evita: una cinta que promete «aceptamos tarjeta» con el pago
// con tarjeta apagado en el panel. Ya pasó con el pie de página y las
// preguntas frecuentes (19/11/2026), y prometer un medio de pago que no
// existe es publicidad engañosa (Ley 29571).

import test from 'node:test';
import assert from 'node:assert/strict';
import { anuncioParaMostrar, mostrarFranja, MENSAJES_DE_FABRICA, LARGO_MAXIMO } from '../src/lib/anuncio.js';

const conWhatsApp = { contacto: { whatsapp: '51 951 278 010' } };

test('sin tocar nada, sale con los mensajes de fábrica y abre WhatsApp', () => {
  const a = anuncioParaMostrar(conWhatsApp);
  assert.deepEqual(a.mensajes, MENSAJES_DE_FABRICA);
  assert.match(a.enlace, /^https:\/\/wa\.me\/51951278010\?text=/);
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
  assert.equal(a.enlace, null);
});

test('no sale en el panel, el taller ni la constancia', () => {
  for (const p of ['/', '/tienda', '/producto/milan', '/checkout']) assert.equal(mostrarFranja(p), true, p);
  for (const p of ['/panel', '/taller', '/constancia']) assert.equal(mostrarFranja(p), false, p);
});
