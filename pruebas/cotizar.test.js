// Muebles personalizados (pedido del dueño, 08/12/2026). Fallos que evita:
// mostrar un precio que no se puede cumplir (un personalizado sin precio salía
// como «Precio por confirmar» con botón de comprar) y cotizaciones que llegan
// por WhatsApp sin medidas o en metros en vez de centímetros.
import test from 'node:test';
import assert from 'node:assert/strict';

import { enlaceDeCotizacion, mensajeDeCotizacion, revisarMedidas, seCotiza, soloSeCotiza } from '../src/lib/cotizar.js';

test('en serie, personalizado o los dos', () => {
  assert.equal(seCotiza({ sizePricing: { queen: 500 } }), false, 'en serie: se compra directo');
  assert.equal(soloSeCotiza({ aMedida: true, sizePricing: {} }), true, 'personalizado: solo se cotiza');
  assert.equal(soloSeCotiza({ aMedida: true, sizePricing: { '120': 800 } }), false, 'con medidas fijas y además a medida');
  assert.equal(seCotiza({ aMedida: true, sizePricing: { '120': 800 } }), true);
});

test('medidas en centímetros: ancho y alto obligatorios, fondo opcional', () => {
  assert.equal(revisarMedidas({ ancho: '180', alto: '200' }), null);
  assert.equal(revisarMedidas({ ancho: '180,5', alto: '200', fondo: '60' }), null, 'acepta coma decimal');
  assert.match(revisarMedidas({ ancho: '', alto: '200' }), /ancho/);
  assert.match(revisarMedidas({ ancho: '1.80', alto: '200' }), /centímetros/, '1.80 son metros, no centímetros');
  assert.match(revisarMedidas({ ancho: '180', alto: '200', fondo: 'abc' }), /fondo/);
});

test('el mensaje de WhatsApp lleva modelo, medidas, color y detalle', () => {
  const m = mensajeDeCotizacion({ producto: { name: 'Ropero Lima' }, color: 'Nogal', ancho: '180', alto: '200,5', fondo: '', nota: ' con 3 cajones ', enlace: 'https://x.pe/producto/ropero' });
  assert.equal(m, 'Hola, quiero cotizar el Ropero Lima a mi medida:\n• Medidas: ancho 180 cm × alto 200.5 cm\n• Color: Nogal\n• Detalle: con 3 cajones\nhttps://x.pe/producto/ropero');
  assert.equal(enlaceDeCotizacion('+51 951 278 010', 'Hola'), 'https://wa.me/51951278010?text=Hola');
});
