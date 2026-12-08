// El menú del panel (src/lib/navPanel.js).
//
// Fallo que evita: al pasar de dos niveles de pestañas a un solo menú
// (diciembre de 2026) es fácil dejar una pantalla sin botón — existiría en el
// código pero el dueño no podría llegar a ella — o esconder un aviso urgente
// (pedido por verificar, reclamo con plazo legal) donde no se ve.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ATAJOS_MOVIL, PANTALLAS_EDITOR, PANTALLAS_PANEL, SECCIONES,
  avisosDeSeccion, seccionDe, urgentesFueraDeAtajos,
} from '../src/lib/navPanel.js';

const enMenu = SECCIONES.flatMap((s) => s.items.map((i) => i.id));

test('cada pantalla del panel y del editor tiene su botón, una sola vez', () => {
  assert.deepEqual([...enMenu].sort(), [...PANTALLAS_PANEL, ...PANTALLAS_EDITOR].sort());
  assert.equal(new Set(enMenu).size, enMenu.length);
});

test('las listas coinciden con lo que de verdad pinta cada archivo', () => {
  const panel = readFileSync(new URL('../src/pages/Orders.jsx', import.meta.url), 'utf8');
  const editor = readFileSync(new URL('../src/pages/CatalogEditor.jsx', import.meta.url), 'utf8');
  for (const id of PANTALLAS_PANEL) assert.ok(panel.includes(`tab === '${id}'`), `Orders.jsx no pinta «${id}»`);
  for (const id of PANTALLAS_EDITOR) assert.ok(editor.includes(`sub === '${id}'`), `CatalogEditor.jsx no pinta «${id}»`);
});

test('los atajos del celular llevan a pantallas que existen', () => {
  for (const a of ATAJOS_MOVIL) assert.ok(enMenu.includes(a.id), a.id);
});

test('lo urgente sube a la sección y, si no tiene atajo, al botón «Más»', () => {
  const contadores = { porVerificar: 2, reclamos: 1, errores: 3, productos: 30, resenas: 4 };
  assert.deepEqual(avisosDeSeccion(seccionDe('reclamos'), contadores), { total: 5, urgente: true });
  // Pedidos ya tiene atajo propio; reclamos y errores no.
  assert.equal(urgentesFueraDeAtajos(contadores), 4);
  // El número de productos es informativo: no enciende la sección.
  assert.deepEqual(avisosDeSeccion(seccionDe('productos'), contadores), { total: 0, urgente: false });
});

// Buscador del panel. Fallos que evita: que «yape» no lleve a Pagos (el
// dueño busca por lo que conoce, no por el nombre de la sección), que salgan
// los productos ocultos de los planes de servicio, y que una sola letra
// llene la pantalla de resultados.
import { buscarEnPanel } from '../src/lib/navPanel.js';

test('el buscador encuentra pantallas, pedidos y productos', () => {
  const datos = {
    pedidos: [{ code: 'CA-1001', nombre: 'José Pérez', telefono: '987654321' }],
    productos: [{ id: 'a', name: 'Cabecera Capitoné' }, { id: 'servicio-x', name: 'Cabecera servicio', esServicio: true }],
  };
  assert.equal(buscarEnPanel('yape', datos).pantallas[0].id, 'pagos');
  assert.equal(buscarEnPanel('jose', datos).pedidos[0].code, 'CA-1001');
  assert.deepEqual(buscarEnPanel('cabecera', datos).productos.map((p) => p.id), ['a']);
  assert.deepEqual(buscarEnPanel('c', datos), { pantallas: [], pedidos: [], productos: [] });
});
