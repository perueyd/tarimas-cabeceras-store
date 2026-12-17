// «Link de pago» por WhatsApp (src/lib/linkPago.js), pedido del dueño 17/12/2026.
//
// Fallos que evita:
// - Que el servidor rechace el pedido con «Elige una forma de pago válida»:
//   pasó con cada método nuevo que se añadía solo en el navegador.
// - Que el mensaje de la ficha nombre un color o una medida que el cliente
//   no eligió, y el dueño cree el link por el producto equivocado.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mensajePedirLink, enlaceWhatsApp, whatsappDelNegocio, METODO_LINK_DE_PAGO } from '../src/lib/linkPago.js';
import { metodosActivos } from '../src/lib/metodosPago.js';

test('el servidor acepta el método «Link de pago»', () => {
  const codigo = fs.readFileSync(new URL('../api/orders.js', import.meta.url), 'utf8');
  const manuales = /const METODOS_MANUALES = \[([^\]]*)\]/.exec(codigo)[1];
  assert.ok(manuales.includes(`'${METODO_LINK_DE_PAGO}'`));
});

test('viene encendido, y se puede apagar desde Pagos', () => {
  assert.equal(metodosActivos({}).linkPago, true);
  assert.equal(metodosActivos({ linkPago: false }).linkPago, false);
});

test('el mensaje lleva solo lo que el cliente eligió', () => {
  const m = mensajePedirLink({ producto: 'Tarima Milán', medida: '2 plazas', color: 'Nogal', opciones: ['Patas: Metal'], cantidad: 2, total: 1200 });
  assert.match(m, /Tarima Milán, medida 2 plazas, color Nogal, Patas: Metal, 2 unidades/);
  assert.match(m, /1[.,\s]?200/);
  const sinColor = mensajePedirLink({ producto: 'Cabecera Viena', total: 300 });
  assert.doesNotMatch(sinColor, /color|medida/);
});

test('sin número de WhatsApp no hay botón', () => {
  assert.equal(enlaceWhatsApp('', 'hola'), null);
  assert.equal(whatsappDelNegocio({ contacto: { whatsapp: '+51 951 278 010' } }), '51951278010');
  assert.match(enlaceWhatsApp('51951278010', 'hola mundo'), /^https:\/\/wa\.me\/51951278010\?text=hola%20mundo$/);
});
