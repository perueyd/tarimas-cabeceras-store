// Cerrar el menú del celular deslizándolo hacia abajo (src/lib/deslizarParaCerrar.js).
//
// El fallo que evita: un roce del dedo al desplazar la lista cerraba el menú
// (o un gesto claro hacia abajo no lo cerraba). Lo que decide es la distancia
// o la rapidez del gesto.

import test from 'node:test';
import assert from 'node:assert/strict';
import { debeCerrar, DISTANCIA_PARA_CERRAR } from '../src/lib/deslizarParaCerrar.js';

test('bajar lo bastante cierra, aunque sea despacio', () => {
  assert.equal(debeCerrar(DISTANCIA_PARA_CERRAR, 2000), true);
  assert.equal(debeCerrar(200, 900), true);
});

test('un gesto corto y rápido hacia abajo también cierra', () => {
  assert.equal(debeCerrar(40, 50), true);
});

test('un roce, subir o un gesto corto y lento no cierran', () => {
  assert.equal(debeCerrar(10, 20), false);
  assert.equal(debeCerrar(50, 600), false);
  assert.equal(debeCerrar(0, 100), false);
  assert.equal(debeCerrar(-80, 100), false);
});
