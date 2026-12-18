// Qué medios de pago se enseñan como logos en la tienda (pedido del dueño,
// 18/12/2026, con la hoja de su Culqi Full: Visa, Mastercard, Amex, Diners,
// Apple Pay, Google Pay, Yape, Plin y billeteras de bancos).
//
// Lo que se enseña tiene que ser verdad (Ley 29571): cada grupo sale solo si
// esa forma de pago está encendida en Panel → Pagos, y cada logo va con el
// camino por el que de verdad se paga así. Apple Pay y Google Pay NO se
// cobran en la web: solo con el link de pago que el dueño crea en su Culqi
// Full, y así se dice.

import { aceptaContraEntrega, metodosActivos } from './metodosPago.js';

export const TARJETAS = ['Visa', 'Mastercard', 'American Express', 'Diners Club'];
export const CON_LINK_DE_PAGO = [...TARJETAS, 'Apple Pay', 'Google Pay', 'Yape', 'Plin', 'Billeteras de bancos'];

/** Grupos de logos para el pie de página y el pago. Vacío si no hay nada encendido. */
export function mediosAceptados(storeConfig = {}, productos = []) {
  const pm = metodosActivos(storeConfig.paymentMethods);
  const grupos = [];
  if (pm.culqi) grupos.push({ titulo: 'Tarjeta en la web', marcas: TARJETAS });
  const directos = [
    pm.yape && 'Yape',
    pm.plin && 'Plin',
    pm.transferencia && 'Transferencia',
    pm.contraEntrega && productos.some(aceptaContraEntrega) && 'Contra entrega',
  ].filter(Boolean);
  if (directos.length) grupos.push({ titulo: 'Directo a nuestra cuenta', marcas: directos });
  // Si las tarjetas ya salen arriba, aquí basta con «Tarjetas»: repetir las
  // cuatro marcas alargaba el pie en el celular.
  if (pm.linkPago) {
    const marcas = pm.culqi ? ['Tarjetas', ...CON_LINK_DE_PAGO.slice(TARJETAS.length)] : CON_LINK_DE_PAGO;
    grupos.push({ titulo: 'Con link de pago por WhatsApp', marcas });
  }
  return grupos;
}
