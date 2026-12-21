// Nada de la tienda se descarga de unpkg.com.
//
// El fallo que evita: el mapa del pago (Leaflet) venía de unpkg.com en
// index.html y el 21/12/2026 el panel mostró «Bloqueado por la política de
// seguridad» hacia ese dominio. Ahora Leaflet va dentro del sitio
// (src/lib/leaflet.js) y la política ya no abre la puerta a unpkg.com.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const leer = (ruta) => readFileSync(new URL(`../${ruta}`, import.meta.url), 'utf8');

test('index.html no carga nada de unpkg.com', () => {
  assert.doesNotMatch(leer('index.html'), /unpkg\.com/);
});

test('la política de seguridad no permite unpkg.com', () => {
  assert.doesNotMatch(leer('vercel.json'), /unpkg\.com/);
});

test('el mapa usa el Leaflet propio, no window.L', () => {
  const mapa = leer('src/components/MapPicker.jsx');
  assert.match(mapa, /import\('\.\.\/lib\/leaflet\.js'\)/);
  assert.doesNotMatch(mapa, /window\.L\b/);
});
