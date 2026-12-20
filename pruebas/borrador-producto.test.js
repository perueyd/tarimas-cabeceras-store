// La ficha de un producto no se pierde al recargar (pedido del dueño,
// 20/12/2026): subía las fotos de un colchón, tuvo que recargar con F5 y
// perdía todo lo escrito. Y se puede guardar como borrador oculto aunque
// falten precio o fotos.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  borrarBorrador, claveBorrador, faltaParaBorrador, guardarBorrador, hayCambios, leerBorrador,
} from '../src/lib/borradorProducto.js';

function memoria() {
  const datos = new Map();
  return {
    getItem: (k) => (datos.has(k) ? datos.get(k) : null),
    setItem: (k, v) => datos.set(k, String(v)),
    removeItem: (k) => datos.delete(k),
  };
}

test('lo escrito se recupera después de recargar, y se borra al guardar', () => {
  const s = memoria();
  const clave = claveBorrador('colchon-x');
  guardarBorrador(s, clave, { id: 'colchon-x', name: 'Colchón X', shortDescription: 'Firme' }, 1000);
  const copia = leerBorrador(s, clave, 2000);
  assert.equal(copia.producto.shortDescription, 'Firme');
  assert.equal(copia.guardadoEn, 1000);
  borrarBorrador(s, clave);
  assert.equal(leerBorrador(s, clave, 2000), null);
});

test('un producto nuevo sin id guarda su copia aparte, y cada producto la suya', () => {
  assert.equal(claveBorrador(''), claveBorrador(undefined));
  assert.notEqual(claveBorrador(''), claveBorrador('colchon-x'));
  assert.notEqual(claveBorrador('a'), claveBorrador('b'));
});

test('una copia de hace más de una semana o rota no se ofrece', () => {
  const s = memoria();
  const clave = claveBorrador('viejo');
  guardarBorrador(s, clave, { id: 'viejo' }, 0);
  assert.equal(leerBorrador(s, clave, 8 * 24 * 60 * 60 * 1000), null);
  s.setItem(clave, '{roto');
  assert.equal(leerBorrador(s, clave), null);
});

test('si la copia es igual a lo guardado, no hay nada que recuperar', () => {
  assert.equal(hayCambios({ id: 'a', name: 'X' }, { id: 'a', name: 'X' }), false);
  assert.equal(hayCambios({ id: 'a', name: 'X' }, { id: 'a', name: 'Y' }), true);
});

test('el borrador pide solo id, nombre y categoría; precio y fotos pueden faltar', () => {
  assert.equal(faltaParaBorrador({ id: 'c', name: 'Colchón', category: 'colchones' }), '');
  assert.match(faltaParaBorrador({ id: '', name: '', category: '' }), /el ID, el nombre y la categoría/);
  assert.match(faltaParaBorrador({ id: 'c', name: 'Colchón', category: '' }), /la categoría/);
});

test('el formulario guarda la copia, la ofrece y el borrador sale oculto', () => {
  const codigo = readFileSync(new URL('../src/pages/editor/ProductosTab.jsx', import.meta.url), 'utf8');
  assert.match(codigo, /guardarBorrador\(window\.localStorage/);
  assert.match(codigo, /Recuperar/);
  assert.match(codigo, /enviar\(\{ \.\.\.p, oculto: true \}\)/);
  // Un borrador incompleto no se puede publicar con «Mostrar en la tienda».
  assert.match(codigo, /p\.oculto && faltaParaMostrar\(p\)/);
});
