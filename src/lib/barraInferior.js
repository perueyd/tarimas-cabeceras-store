// Barra de botones abajo en el celular (pedido del dueño, 10/12/2026: «si los
// botones aparecen abajo, ¿no sería más cómodo?»). Con el pulgar se llega
// mejor abajo que a la esquina de arriba.

/**
 * En qué páginas sale la barra. NO sale donde ya hay algo fijo abajo o donde
 * la persona viene a una sola cosa:
 * - la ficha y el armador tienen su propia barra de compra abajo: se taparían;
 * - el pago: ahí solo debe estar el botón de pagar;
 * - el live, la constancia y el taller: nada delante (ver App.jsx);
 * - el panel tiene su propio menú abajo.
 */
export function mostrarBarraInferior(pathname = '') {
  const p = String(pathname);
  if (p.startsWith('/panel') || p.startsWith('/producto/') || p.startsWith('/live')) return false;
  return !['/checkout', '/arma-tu-dormitorio', '/constancia', '/taller'].includes(p);
}

/** El botón de la barra que corresponde a la página abierta (para resaltarlo). */
export function botonActivo(pathname = '') {
  const p = String(pathname);
  if (p === '/') return 'inicio';
  if (p === '/tienda') return 'tienda';
  if (p === '/carrito') return 'carrito';
  if (p === '/seguimiento') return 'rastrear';
  return null;
}
