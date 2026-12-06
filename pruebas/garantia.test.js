// «Mi garantía» (06/12/2026): el cliente ve hasta cuándo vale la garantía de
// cada producto. Lo que evitan estas pruebas: que la garantía cuente desde la
// compra y no desde la entrega, que se calcule mal un fin de mes, y que un
// producto sin plazo escrito aparezca «sin garantía» (la legal existe siempre).
import test from 'node:test';
import assert from 'node:assert/strict';
import { garantiaDeItem, inicioDeGarantia, mesesDeGarantia, sumarMeses } from '../src/lib/garantia.js';

test('lee el plazo de la ficha', () => {
  assert.equal(mesesDeGarantia('5 años'), 60);
  assert.equal(mesesDeGarantia('12 meses'), 12);
  assert.equal(mesesDeGarantia('1 año'), 12);
  assert.equal(mesesDeGarantia(''), null);
  assert.equal(mesesDeGarantia('de por vida'), null);
});

test('cuenta desde la entrega, no desde la compra', () => {
  const pedido = { estado: 'Entregado', fecha: '2026-11-20T10:00:00Z', entregadoEn: '2026-11-25T22:00:00Z' };
  assert.equal(inicioDeGarantia(pedido), '2026-11-25');
  const g = garantiaDeItem(pedido, '5 años', '2026-12-06');
  assert.equal(g.estado, 'vigente');
  assert.equal(g.hasta, '2031-11-25');
});

test('pedidos sin entregar o cancelados', () => {
  assert.equal(garantiaDeItem({ estado: 'Pagado' }, '5 años', '2026-12-06').estado, 'por-entregar');
  assert.equal(garantiaDeItem({ estado: 'Cancelado' }, '5 años', '2026-12-06').estado, 'cancelado');
});

test('sin plazo escrito queda la garantía legal, nunca «sin garantía»', () => {
  const g = garantiaDeItem({ estado: 'Entregado', entregadoEn: '2026-11-25' }, undefined, '2026-12-06');
  assert.equal(g.estado, 'legal');
});

test('vencida y fin de mes', () => {
  assert.equal(garantiaDeItem({ estado: 'Entregado', entregadoEn: '2024-01-10' }, '12 meses', '2026-12-06').estado, 'vencida');
  assert.equal(sumarMeses('2026-01-31', 1), '2026-02-28');
});
