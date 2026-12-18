// Pruebas de los métodos de pago que ofrece la tienda (Yape, Plin, tarjeta…).

import test from 'node:test';
import assert from 'node:assert/strict';

import { billetera, metodosActivos } from '../src/lib/metodosPago.js';

// Fallo que evita: al separar Yape y Plin, una tienda configurada con el
// método antiguo "yapePlin" se habría quedado sin ninguno de los dos.
test('métodos de pago: la configuración antigua sigue valiendo', () => {
  // El link de pago por WhatsApp viene encendido (17/12/2026, ver linkPago.js).
  assert.deepEqual(metodosActivos({}), { culqi: true, transferencia: true, contraEntrega: false, linkPago: true, yape: true, plin: true });
  assert.deepEqual(metodosActivos({ culqi: true, yapePlin: false, transferencia: true }), { culqi: true, transferencia: true, contraEntrega: false, linkPago: true, yape: false, plin: false });
  // Contra entrega NO se enciende solo: compromete fabricar antes de cobrar.
  assert.equal(metodosActivos({}).contraEntrega, false);
  assert.equal(metodosActivos({ contraEntrega: true }).contraEntrega, true);
  assert.equal(metodosActivos({ yapePlin: true, plin: false }).plin, false, 'lo nuevo manda sobre lo antiguo');
  assert.equal(billetera({ yape: '951', yapeTitular: 'ED' }, 'plin').numero, '951', 'Plin hereda el número de Yape');
  assert.equal(billetera({ yape: '951', plin: '952', plinQr: 'q.png' }, 'plin').qr, 'q.png');
});

// Fallo que evita (19/11/2026): la tarjeta estaba apagada en el panel, pero el
// pie de página, la portada, una pregunta frecuente y las condiciones de
// compra seguían diciendo «aceptamos tarjeta». El panel ahora los señala.
test('con la tarjeta apagada se encuentran los textos que todavía la prometen', async () => {
  const { textosQueMencionanTarjeta } = await import('../src/lib/metodosPago.js');
  const cfg = {
    footer: { paymentText: 'Pagos procesados de forma segura con Culqi.' },
    // Los pasos «Comprar es simple» de la portada ya no se muestran
    // (11/12/2026): aunque sigan guardados, no cuentan.
    landing: { comoFunciona: { pasos: [{ texto: 'Con tarjeta o Yape a través de Culqi.' }] } },
    faq: [{ q: '¿Cómo puedo pagar?', a: 'Aceptamos Yape/Plin y tarjeta.' }, { q: '¿Hacen envíos?', a: 'Sí, a todo Lima.' }],
    cuotasTexto: 'sin intereses con tu tarjeta',
    legal: { terminosTexto: '4. CONTRATO\nSe cierra al pagar.\n\n5. FORMAS DE PAGO\nAceptamos tarjeta y Yape a través de Culqi. En los pagos directos…' },
  };
  const hallados = textosQueMencionanTarjeta(cfg).map((h) => h.donde);
  assert.equal(hallados.length, 3, JSON.stringify(hallados));
  assert.ok(hallados.some((d) => d.includes('Logo y colores')));
  assert.ok(hallados.some((d) => d.includes('¿Cómo puedo pagar?')));
  assert.ok(!hallados.some((d) => d.includes('cuotas')), 'las cuotas no se muestran si no hay número de cuotas');
  assert.match(textosQueMencionanTarjeta(cfg).at(-1).texto, /^Aceptamos tarjeta/, 'de las condiciones se enseña solo la frase');
  assert.deepEqual(textosQueMencionanTarjeta({ faq: [{ q: 'x', a: 'Yape y Plin' }] }), []);
});

// Contra entrega POR PRODUCTO (pedido del dueño, 18/12/2026). El fallo que
// evita: cobrar al recibir un mueble a medida que el dueño no marcó, porque
// si nadie lo recibe esa pieza no se le vende a otro. Se activa uno por uno.
test('contra entrega: solo los productos que el dueño marcó', async () => {
  const { aceptaContraEntrega, sinContraEntrega } = await import('../src/lib/metodosPago.js');
  assert.equal(aceptaContraEntrega({ id: 'a' }), false, 'sin marcar no lo acepta');
  assert.equal(aceptaContraEntrega({ id: 'a', contraEntrega: true }), true);
  assert.equal(aceptaContraEntrega(undefined), false, 'un producto que ya no existe tampoco');
  const si = { id: 'si', contraEntrega: true };
  const no = { id: 'no' };
  assert.deepEqual(sinContraEntrega([si, si]), []);
  assert.deepEqual(sinContraEntrega([si, no]), [no], 'basta uno sin marcar para que el pedido no pueda ir contra entrega');
});

// El servidor lo vuelve a comprobar: el navegador puede saltarse lo que esconde.
test('contra entrega: el servidor rechaza un pedido con productos no marcados', async () => {
  const fs = await import('node:fs');
  const codigo = fs.readFileSync(new URL('../api/orders.js', import.meta.url), 'utf8');
  assert.match(codigo, /metodo === 'Contra entrega'[\s\S]{0,400}sinContraEntrega\(/);
});
