// El canal de WhatsApp sale en el pie y al terminar la compra (06/12/2026).
// Solo se muestra un enlace de canal de verdad: un error de tipeo en el panel
// no puede mandar al cliente a otro sitio.
import test from 'node:test';
import assert from 'node:assert/strict';
import { canalWhatsapp } from '../src/lib/contacto.js';
import { storeConfig } from '../src/data/catalog.js';

test('acepta solo enlaces de canal de WhatsApp', () => {
  const con = (canal) => canalWhatsapp({ contacto: { canalWhatsapp: canal } });
  assert.equal(con('https://whatsapp.com/channel/0029VbDWZSvA2pL2Z3VBkO1I'), 'https://whatsapp.com/channel/0029VbDWZSvA2pL2Z3VBkO1I');
  assert.equal(con('https://otro-sitio.com/channel/0029VbDWZSvA2pL2Z3VBkO1I'), '');
  assert.equal(con('javascript:alert(1)'), '');
  assert.equal(con(''), '');
});

test('el canal del dueño viene de fábrica', () => {
  assert.notEqual(canalWhatsapp(storeConfig), '');
});
