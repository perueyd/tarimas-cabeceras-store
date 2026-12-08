// Buscador y botón «siguiente paso» de Pedidos (src/lib/pedidos.js).
//
// Fallos que evita: que «jose» no encuentre a «José», que un teléfono escrito
// con espacios no encuentre el pedido guardado con +51, que dos cifras sueltas
// (un «12») saquen medio listado por coincidir con cualquier teléfono, y que
// el botón grande lleve un pedido cancelado o entregado a otro estado.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buscarPedidos, siguientePaso } from '../src/lib/pedidos.js';

const pedidos = [
  { code: 'CA-1001', nombre: 'José Pérez', telefono: '+51987654321', docNumero: '45678912' },
  { code: 'CA-1002', nombre: 'Ana Ruiz', telefono: '912345678', docNumero: '20123456789', razonSocial: 'Muebles Lima SAC' },
];

test('busca sin importar tildes ni mayúsculas', () => {
  assert.deepEqual(buscarPedidos(pedidos, 'jose').map((p) => p.code), ['CA-1001']);
  assert.deepEqual(buscarPedidos(pedidos, 'ca-1002').map((p) => p.code), ['CA-1002']);
  assert.deepEqual(buscarPedidos(pedidos, 'muebles lima').map((p) => p.code), ['CA-1002']);
});

test('busca por teléfono o documento solo con sus cifras', () => {
  assert.deepEqual(buscarPedidos(pedidos, '987 654 321').map((p) => p.code), ['CA-1001']);
  assert.deepEqual(buscarPedidos(pedidos, '45678912').map((p) => p.code), ['CA-1001']);
  assert.equal(buscarPedidos(pedidos, '12').length, 0);
});

test('sin texto devuelve todo', () => {
  assert.equal(buscarPedidos(pedidos, '  ').length, 2);
});

test('el botón grande solo avanza un paso', () => {
  assert.equal(siguientePaso('Pago por verificar').estado, 'Pagado');
  assert.equal(siguientePaso('Pagado').estado, 'Entregado');
  assert.equal(siguientePaso('Entregado'), null);
  assert.equal(siguientePaso('Cancelado'), null);
});

// Comparación con la semana anterior del Inicio. Fallos que evita: contar
// pedidos por verificar o de prueba como ventas, y dividir entre cero cuando
// la semana anterior no vendió nada.
import { compararSemanas } from '../src/lib/pedidos.js';

test('compara los últimos 7 días con los 7 anteriores', () => {
  const ahora = Date.parse('2026-12-08T15:00:00Z');
  const hace = (d) => new Date(ahora - d * 86400000).toISOString();
  const r = compararSemanas([
    { estado: 'Pagado', monto: 600, fecha: hace(1) },
    { estado: 'Entregado', monto: 0.1, fecha: hace(2) },
    { estado: 'Pago por verificar', monto: 999, fecha: hace(1) },
    { estado: 'Pagado', monto: 999, fecha: hace(1), prueba: true },
    { estado: 'Entregado', monto: 500, fecha: hace(9) },
    { estado: 'Pagado', monto: 777, fecha: hace(20) },
  ], ahora);
  assert.deepEqual(r, { estaSemana: 600.1, semanaAnterior: 500, cambio: 20 });
});

test('sin ventas la semana anterior no inventa un porcentaje', () => {
  assert.equal(compararSemanas([{ estado: 'Pagado', monto: 100, fecha: new Date().toISOString() }]).cambio, null);
});
