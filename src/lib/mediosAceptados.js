// Qué medios de pago se enseñan como logos en la tienda (pedido del dueño,
// 18/12/2026, con la hoja de su Culqi Full: Visa, Mastercard, Amex, Diners,
// Apple Pay, Google Pay, Yape, Plin y billeteras de bancos).
//
// Lo que se enseña tiene que ser verdad (Ley 29571): cada grupo sale solo si
// esa forma de pago está encendida en Panel → Pagos, y cada logo va con el
// camino por el que de verdad se paga así. Apple Pay y Google Pay NO se
// cobran en la web: solo con el link de pago que el dueño crea en su Culqi
// Full, y así se dice. Desde el 18/12/2026 tampoco la tarjeta: en la web
// Culqi solo cobra Cuotéalo BCP (src/lib/mediosCulqi.js).

import { aceptaContraEntrega, metodosActivos } from './metodosPago.js';

export const TARJETAS = ['Visa', 'Mastercard', 'American Express', 'Diners Club'];
export const CON_LINK_DE_PAGO = [...TARJETAS, 'Apple Pay', 'Google Pay', 'Yape', 'Plin', 'Billeteras de bancos'];

/** Grupos de logos para el pie de página y el pago. Vacío si no hay nada encendido. */
export function mediosAceptados(storeConfig = {}, productos = []) {
  const pm = metodosActivos(storeConfig.paymentMethods);
  const grupos = [];
  if (pm.culqi) grupos.push({ titulo: 'En la web (desde S/ 100)', marcas: ['Cuotéalo BCP'] });
  const directos = [
    pm.yape && 'Yape',
    pm.plin && 'Plin',
    pm.transferencia && 'Transferencia',
    pm.contraEntrega && productos.some(aceptaContraEntrega) && 'Contra entrega',
  ].filter(Boolean);
  if (directos.length) grupos.push({ titulo: 'Directo a nuestra cuenta', marcas: directos });
  if (pm.linkPago) grupos.push({ titulo: 'Con link de pago por WhatsApp', marcas: CON_LINK_DE_PAGO });
  return grupos;
}
