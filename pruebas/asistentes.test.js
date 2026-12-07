// Pruebas de los dos asistentes (CHAT-ED y JARVIS), revisión del 07/12/2026.
//
// Cada una evita un fallo concreto:
// - esModeloMuerto: un 400 cualquiera (mensaje mal armado) se tomaba como
//   «modelo retirado» y JARVIS decía «Groq retiró los modelos» sin ser cierto.
// - recortarHistorial: se cortaba a 12 mensajes a ciegas; podía quedar un
//   resultado de herramienta sin el mensaje que la pidió y Groq rechazaba
//   la conversación entera.
// - resumirProductos: CHAT-ED tenía su propia copia del cálculo de ofertas y
//   no conocía los recargos de las opciones, así que cotizaba menos de lo que
//   después cobraba el pago.

import test from 'node:test';
import assert from 'node:assert/strict';

process.env.GROQ_API_KEY ||= 'prueba';

const { esModeloMuerto } = await import('../api/_modelo-ia.js');
const { recortarHistorial } = await import('../api/jarvis.js');
const { resumirProductos } = await import('../api/_bot-conocimiento.js');
const { getUnitPrice } = await import('../src/lib/pricing.js');

function errorDeGroq(status, mensaje) {
  const err = new Error(mensaje);
  err.status = status;
  return err;
}

test('un 404 o un 400 de modelo retirado cuentan como modelo muerto', () => {
  assert.equal(esModeloMuerto(errorDeGroq(404, 'not found')), true);
  assert.equal(esModeloMuerto(errorDeGroq(400, 'The model `x` has been decommissioned')), true);
  assert.equal(esModeloMuerto(errorDeGroq(400, 'model_not_found')), true);
});

test('un 400 por un mensaje mal armado NO es un modelo muerto', () => {
  assert.equal(esModeloMuerto(errorDeGroq(400, "'messages.3' : tool_call_id is missing")), false);
  assert.equal(esModeloMuerto(errorDeGroq(500, 'model not found')), false);
});

test('el historial empieza siempre en un mensaje del dueño', () => {
  const lista = [
    { role: 'user', content: 'hola' },
    { role: 'assistant', content: '', tool_calls: [{ id: 'a' }] },
    { role: 'tool', tool_call_id: 'a', content: 'ok' },
    { role: 'assistant', content: 'listo' },
    { role: 'user', content: 'y ahora?' },
    { role: 'assistant', content: 'claro' },
  ];
  // Con una ventana de 4 el corte caería en el resultado de la herramienta.
  const recortado = recortarHistorial(lista, 4);
  assert.equal(recortado[0].role, 'user');
  assert.equal(recortado[0].content, 'y ahora?');
  assert.ok(!recortado.some((m) => m.role === 'tool'));
});

test('si en la ventana no hay mensaje del dueño, toma desde su último mensaje', () => {
  const lista = [
    { role: 'user', content: 'abre pedidos' },
    { role: 'assistant', content: '', tool_calls: [{ id: 'a' }] },
    { role: 'tool', tool_call_id: 'a', content: 'ok' },
    { role: 'assistant', content: 'hecho' },
  ];
  const recortado = recortarHistorial(lista, 2);
  assert.equal(recortado[0].content, 'abre pedidos');
  assert.equal(recortado.length, 4);
});

const producto = {
  id: 'milan',
  name: 'Cabecera Milán',
  category: 'cabeceras',
  sizePricing: { queen: 500, king: 600 },
  offerPricing: { queen: 450 },
  opciones: [
    { id: 'tela', label: 'Tela', valores: [{ id: 'lino', label: 'Lino', precioExtra: 0 }, { id: 'anti', label: 'Antifluido', precioExtra: 50 }] },
  ],
};
const medidas = [{ id: 'queen', label: 'Queen' }, { id: 'king', label: 'King' }];
const categorias = [{ id: 'cabeceras', label: 'Cabeceras tapizadas' }];

test('CHAT-ED cotiza el mismo precio que cobra el pago, con sus recargos', () => {
  const texto = resumirProductos([producto], medidas, categorias);
  // El precio de oferta de la medida, igual que getUnitPrice sin opciones.
  assert.equal(getUnitPrice(producto, 'queen', {}).unitPrice, 450);
  assert.match(texto, /Queen S\/ 450 \(rebajado\)/);
  assert.match(texto, /King S\/ 600(?! \(rebajado\))/);
  // El recargo de la tela: el pago cobra 450 + 50 = 500.
  assert.equal(getUnitPrice(producto, 'queen', { tela: 'anti' }).unitPrice, 500);
  assert.match(texto, /Antifluido \+S\/ 50/);
});

test('las categorías salen con su nombre y los productos de servicio no salen', () => {
  const servicio = { id: 'servicio-x', name: 'Plan X', category: 'cabeceras', esServicio: true, sizePricing: { servicio: 99 } };
  const sinCategoria = { id: 'suelto', name: 'Producto suelto', category: 'borrada', sizePricing: { queen: 100 } };
  const texto = resumirProductos([producto, servicio, sinCategoria], medidas, categorias);
  assert.match(texto, /CABECERAS TAPIZADAS:/);
  assert.match(texto, /BORRADA:\n- Producto suelto/);
  assert.doesNotMatch(texto, /Plan X/);
});
