// «Cambiar precios» rápido de la lista de productos (src/lib/precioRapido.js).
//
// Fallos que evita: guardar un precio vacío o en cero (el producto quedaría
// sin poder comprarse), no entender la coma que se escribe en el celular
// («349,90»), y dejar una oferta igual o más cara que el precio normal: la
// tienda la anunciaría como rebaja sin serlo (Ley 29571).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { revisarPreciosRapidos } from '../src/lib/precioRapido.js';

test('acepta precios válidos y entiende la coma', () => {
  assert.deepEqual(revisarPreciosRapidos({ '2p': '349,90', king: '499' }).precios, { '2p': 349.9, king: 499 });
});

test('rechaza vacío, cero o texto', () => {
  for (const malo of ['', '0', '-5', 'abc']) {
    assert.ok(revisarPreciosRapidos({ '2p': malo }).error, malo);
  }
});

test('la oferta tiene que quedar por debajo del precio normal', () => {
  const r = revisarPreciosRapidos({ '2p': '300' }, { '2p': 320 }, () => '2 plazas');
  assert.match(r.error, /2 plazas.*oferta/);
  assert.ok(revisarPreciosRapidos({ '2p': '350' }, { '2p': 320 }).precios);
});
