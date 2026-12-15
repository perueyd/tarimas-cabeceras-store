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
