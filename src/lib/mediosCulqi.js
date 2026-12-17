// Medios de pago de Culqi que se ofrecen en la ventana de pago.

/** Cuotéalo BCP solo acepta pedidos desde S/ 100: por debajo ni se crea la orden. */
export const MINIMO_CUOTEALO = 100;

/*
 * Por Culqi solo van TARJETA y CUOTÉALO (decisión del dueño, 15/12/2026). Yape
 * y las billeteras con QR se apagaron para no pagar la comisión de Culqi: el
 * Yape se cobra directo al número del negocio (método «Yape» de Panel →
 * Pagos). PagoEfectivo ya estaba apagado (11/12/2026). Se apagan aquí y no en
 * el panel de Culqi para que la ventana nunca los enseñe.
 */
export function mediosDeCulqi(total, hayOrden) {
  const t = Number(total) || 0;
  return {
    tarjeta: true,
    yape: false,
    billetera: false,
    bancaMovil: false,
    agente: false,
    cuotealo: hayOrden && t >= MINIMO_CUOTEALO,
  };
}

/**
 * La línea «Págalo en cuotas» junto al precio de la ficha (pedido del dueño,
 * 17/12/2026). Solo si el pago con tarjeta (Culqi) está encendido: prometer
 * cuotas que el pago no ofrece es publicidad engañosa (Ley 29571). Cuotéalo
 * solo se nombra desde su mínimo. No dice cuánto sale cada cuota: los
 * intereses los pone el banco de cada cliente.
 */
export function textoDeCuotas(conTarjeta, precio) {
  const p = Number(precio) || 0;
  if (!conTarjeta || p <= 0) return '';
  return p >= MINIMO_CUOTEALO
    ? 'Págalo en cuotas con tarjeta de crédito o con Cuotéalo BCP'
    : 'Págalo en cuotas con tu tarjeta de crédito';
}
