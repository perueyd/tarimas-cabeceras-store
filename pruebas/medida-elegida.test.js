// Fallo que evita: quien elegía «Queen» y abría otro modelo volvía a ver la
// primera medida, y el enlace copiado de una ficha no guardaba la medida
// (08/12/2026). Pero nunca se puede abrir en una medida que el modelo no vende.
import test from 'node:test';
import assert from 'node:assert/strict';

import { medidaInicial } from '../src/lib/medidaElegida.js';

const medidas = [{ id: '1.5plazas' }, { id: '2plazas' }, { id: 'queen' }, { id: 'king' }];

test('la medida del enlace manda sobre la recordada', () => {
  assert.equal(medidaInicial({ pedida: 'king', recordada: 'queen', disponibles: medidas }), 'king');
});

test('sin medida en el enlace se abre en la que el cliente eligió antes', () => {
  assert.equal(medidaInicial({ pedida: null, recordada: 'queen', disponibles: medidas }), 'queen');
});

test('si el modelo no viene en esa medida, se abre en la primera que tiene', () => {
  assert.equal(medidaInicial({ pedida: 'super-king', recordada: 'queen', disponibles: [{ id: '2plazas' }] }), '2plazas');
  assert.equal(medidaInicial({ recordada: null, disponibles: medidas }), '1.5plazas');
  assert.equal(medidaInicial({ pedida: 'queen', disponibles: [] }), undefined, 'catálogo aún sin cargar');
});
