// El catálogo para Google Shopping, Meta y TikTok (api/_rutas/feed.js),
// mejorado el 18/12/2026 (pedido del dueño: salir en Google Shopping).
//
// Los fallos que evita: un anuncio con un precio distinto al de la ficha
// (publicidad engañosa, Ley 29571, y Google lo suspende), las ofertas
// anunciadas sin tachar el precio normal, cada medida como un producto suelto,
// y decir «fabricado en Lima» de algo que se revende de un proveedor.

import test from 'node:test';
import assert from 'node:assert/strict';
import { filas } from '../api/_rutas/feed.js';
import { getEffectivePrice } from '../src/lib/pricing.js';

const catalogo = {
  categories: [{ id: 'cabeceras', label: 'Cabeceras' }, { id: 'chapas', label: 'Cerraduras y chapas' }],
  sizes: [{ id: '2p', label: '2 Plazas' }, { id: 'q', label: 'Queen' }],
  products: [
    { id: 'milan', name: 'Milán', category: 'cabeceras', baseImage: '/productos/m.webp', sizePricing: { '2p': 300, q: 400 }, offerPricing: { q: 350 } },
    { id: 'chapa', name: 'Chapa', category: 'chapas', baseImage: '/productos/c.webp', sizePricing: { '2p': 80 }, specs: { Marca: 'Travex' } },
    { id: 'oculto', name: 'X', oculto: true, baseImage: '/x.webp', sizePricing: { '2p': 10 } },
    { id: 'sinfoto', name: 'Y', sizePricing: { '2p': 10 } },
  ],
};

test('feed: el precio es el mismo de la ficha y la oferta va tachando el normal', () => {
  const l = filas(catalogo);
  const queen = l.find((f) => f.id === 'milan-q');
  const ficha = getEffectivePrice(catalogo.products[0], 'q');
  assert.equal(queen.precio, ficha.original);
  assert.equal(queen.precioOferta, ficha.final);
  const dos = l.find((f) => f.id === 'milan-2p');
  assert.equal(dos.precio, 300);
  assert.equal(dos.precioOferta, null, 'sin oferta no se inventa un precio rebajado');
});

test('feed: las medidas de un modelo van juntas, con su nombre de categoría', () => {
  const l = filas(catalogo);
  assert.deepEqual(l.filter((f) => f.grupo === 'milan').map((f) => f.medida), ['2 Plazas', 'Queen']);
  assert.equal(l[0].categoria, 'Cabeceras');
});

test('feed: lo revendido lleva la marca del fabricante y nada dice «fabricado en Lima»', () => {
  const l = filas(catalogo);
  assert.equal(l.find((f) => f.grupo === 'chapa').marca, 'Travex');
  assert.equal(l.find((f) => f.grupo === 'milan').marca, 'Corporación Agamenón');
  for (const f of l) assert.doesNotMatch(f.descripcion, /fabricad/i);
});

test('feed: no salen productos ocultos ni sin foto', () => {
  const grupos = new Set(filas(catalogo).map((f) => f.grupo));
  assert.ok(!grupos.has('oculto') && !grupos.has('sinfoto'));
});
