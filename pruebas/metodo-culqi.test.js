// Fallo que evita: todos los cobros de Culqi se guardaban como «Tarjeta/Yape
// (Culqi)» y el dueño no podía cuadrar su caja con los depósitos de Culqi,
// que cobra otra comisión según el medio (pedido del dueño, 08/12/2026).
// Solo se afirma el medio cuando la respuesta de Culqi no deja dudas.
import test from 'node:test';
import assert from 'node:assert/strict';

import { METODO_CULQI, metodoDelCargo } from '../api/_cobro.js';

test('tarjeta: el origen del cargo trae datos de tarjeta', () => {
  assert.equal(metodoDelCargo({ source: { object: 'token', type: 'card', iin: { bin: '411111', card_brand: 'Visa' } } }, 'tkn_live_x'), METODO_CULQI.tarjeta);
});

test('Yape: el origen dice yape o el token empieza por ype_', () => {
  assert.equal(metodoDelCargo({ source: { object: 'token', type: 'yape' } }, 'x'), METODO_CULQI.yape);
  assert.equal(metodoDelCargo({ source: { object: 'token' } }, 'ype_live_123'), METODO_CULQI.yape);
});

test('con dudas no se inventa: queda «Tarjeta/Yape (Culqi)»', () => {
  assert.equal(metodoDelCargo({ object: 'charge', id: 'chr_1' }, 'tkn'), METODO_CULQI.dudoso);
  assert.equal(metodoDelCargo({ source: { type: 'yape', iin: { card_brand: 'Visa' } } }, 'x'), METODO_CULQI.dudoso, 'señales contrarias');
  assert.equal(metodoDelCargo(undefined), METODO_CULQI.dudoso);
});
