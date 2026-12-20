// Filtros de la tienda, orden por precio, texto de cada categoría y pasar
// fotos con el dedo (pedido del dueño, 20/12/2026).
//
// Fallos que evita:
// - La página de Colchones decía «a tu medida» y «elige el color y visualiza
//   el cambio», que es falso para colchones de marca (Ley 29571).
// - Las especificaciones están escritas con varias grafías («Bonell»,
//   «Bicónicos Bonnell»): el filtro de tipo no puede partirse en tres.

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aplicarFiltros, especificacion, filtrosDisponibles, firmezaDe, ordenarPorPrecio, textosDeCategoria, tipoDe,
} from '../src/lib/filtrosTienda.js';
import { pasoDelGesto, siguienteIndice } from '../src/lib/deslizarFotos.js';

const colchon = (id, specs, precio) => ({ id, name: id, category: 'colchones', specs, sizePricing: { q: precio }, tintable: false });
const C = [
  colchon('a', { Marca: 'Drimer', Firmeza: 'Firme', Resortes: 'Bicónicos Bonnell' }, 900),
  colchon('b', { Marca: 'Forli', Firmeza: 'Media', Resortes: 'Pocket (independientes)' }, 1500),
  colchon('c', { Marca: 'Drimer', Firmeza: 'firme', Resortes: 'Bonell — 168 en 1½ plaza' }, 700),
  colchon('d', { Marca: 'Hurtado', Relleno: 'Espuma' }, 400),
];

test('las especificaciones se leen guardadas como objeto o como lista', () => {
  assert.equal(especificacion({ specs: { Marca: 'Drimer' } }, 'marca'), 'Drimer');
  assert.equal(especificacion({ specs: [{ label: 'Marca', value: 'Forli' }] }, 'Marca'), 'Forli');
  assert.equal(especificacion({ specs: {} }, 'Marca'), null);
});

test('el tipo junta las distintas grafías de Bonnell y reconoce Pocket y Espuma', () => {
  assert.deepEqual(C.map(tipoDe), ['Resortes Bonnell', 'Resortes Pocket', 'Resortes Bonnell', 'Espuma']);
  assert.equal(firmezaDe(C[2]), 'Firme', '«firme» y «Firme» son la misma opción');
});

test('solo se ofrecen filtros con al menos dos opciones', () => {
  const ids = filtrosDisponibles(C).map((f) => f.id);
  assert.deepEqual(ids, ['marca', 'firmeza', 'tipo']);
  const marca = filtrosDisponibles(C).find((f) => f.id === 'marca');
  assert.equal(marca.opciones[0], 'Drimer', 'la marca con más productos va primero');
  // Cabeceras sin marca ni firmeza: no sale ningún filtro.
  assert.deepEqual(filtrosDisponibles([{ id: 'x', specs: {} }, { id: 'y' }]), []);
});

test('los filtros se combinan', () => {
  assert.deepEqual(aplicarFiltros(C, { marca: 'Drimer', firmeza: 'Firme' }).map((p) => p.id), ['a', 'c']);
  assert.deepEqual(aplicarFiltros(C, { tipo: 'Resortes Pocket' }).map((p) => p.id), ['b']);
  assert.equal(aplicarFiltros(C, {}).length, 4);
});

test('ordenar por precio; lo que se cotiza va al final', () => {
  const conCotizado = [...C, { id: 'z', sizePricing: {}, aMedida: true }];
  assert.deepEqual(ordenarPorPrecio(conCotizado, 'menor').map((p) => p.id), ['d', 'c', 'a', 'b', 'z']);
  assert.deepEqual(ordenarPorPrecio(conCotizado, 'mayor').map((p) => p.id), ['b', 'a', 'c', 'd', 'z']);
  assert.deepEqual(ordenarPorPrecio(C, '').map((p) => p.id), ['a', 'b', 'c', 'd'], 'sin orden, el del dueño');
});

test('colchones de marca no dicen «a tu medida» ni hablan de color; las marcas salen solas', () => {
  const t = textosDeCategoria('Colchones', C);
  assert.equal(t.titulo, 'Colchones');
  assert.equal(t.frase, 'Colchones de marcas como Drimer, Forli y Hurtado, con garantía del fabricante. Entrega en Lima.');
  assert.doesNotMatch(t.frase, /color|a tu medida/i);
  // Una marca nueva (Paraíso) aparece sin tocar el código.
  const conParaiso = textosDeCategoria('Colchones', [...C, colchon('e', { Marca: 'Paraíso' }, 800)]);
  assert.match(conParaiso.frase, /Paraíso/);
});

test('la frase escrita en el panel manda sobre la automática; vacía, vuelve la automática', () => {
  const propia = 'Colchones Drimer, Forli y Vida Global, con garantía del fabricante. Entrega en Lima.';
  assert.equal(textosDeCategoria('Colchones', C, propia).frase, propia);
  assert.equal(textosDeCategoria('Colchones', C, propia).titulo, 'Colchones');
  assert.match(textosDeCategoria('Colchones', C, '   ').frase, /Hurtado/);
});

test('lo hecho a medida sigue diciendo «a tu medida», y solo habla de color si se repinta', () => {
  const cabeceras = [{ id: 'k', tintable: true, specs: {} }];
  assert.equal(textosDeCategoria('Cabeceras', cabeceras).titulo, 'Cabeceras a tu medida');
  assert.match(textosDeCategoria('Cabeceras', cabeceras).frase, /color/);
  assert.doesNotMatch(textosDeCategoria('Melamina', [{ id: 'm', tintable: false }]).frase, /color/);
});

test('deslizar: a la izquierda avanza, a la derecha retrocede, bajar la página no cuenta', () => {
  assert.equal(pasoDelGesto(-80, 5), 1);
  assert.equal(pasoDelGesto(80, 5), -1);
  assert.equal(pasoDelGesto(-20, 0), 0, 'un toque no es deslizar');
  assert.equal(pasoDelGesto(-60, 120), 0, 'estaba bajando la página');
  assert.equal(siguienteIndice(2, 1, 3), 0, 'después de la última vuelve a la primera');
  assert.equal(siguienteIndice(0, -1, 3), 2);
});
