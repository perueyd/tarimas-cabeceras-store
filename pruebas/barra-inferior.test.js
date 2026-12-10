// Barra de botones abajo en el celular (src/lib/barraInferior.js).
//
// El fallo que evita: en la ficha y en el armador ya hay una barra fija abajo
// con el botón de compra. Si la barra del menú saliera ahí también, una
// taparía a la otra y el cliente no podría añadir al carrito. Tampoco puede
// salir en el pago, el live, la constancia, el taller ni el panel.

import test from 'node:test';
import assert from 'node:assert/strict';
import { mostrarBarraInferior, botonActivo } from '../src/lib/barraInferior.js';

test('sale en las páginas de navegar', () => {
  for (const p of ['/', '/tienda', '/carrito', '/seguimiento', '/garantia', '/gracias', '/servicios', '/libro-de-reclamaciones']) {
    assert.equal(mostrarBarraInferior(p), true, p);
  }
});

test('no sale donde ya hay algo fijo abajo o la persona viene a una sola cosa', () => {
  for (const p of ['/producto/milan', '/arma-tu-dormitorio', '/checkout', '/live', '/constancia', '/taller', '/panel']) {
    assert.equal(mostrarBarraInferior(p), false, p);
  }
});

test('resalta el botón de la página abierta', () => {
  assert.equal(botonActivo('/'), 'inicio');
  assert.equal(botonActivo('/carrito'), 'carrito');
  assert.equal(botonActivo('/garantia'), null);
});
