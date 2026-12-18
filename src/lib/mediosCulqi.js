// Medios de pago de Culqi que se ofrecen en la ventana de pago.

/** Cuotéalo BCP solo acepta pedidos desde S/ 100: por debajo ni se crea la orden. */
export const MINIMO_CUOTEALO = 100;

/*
 * En la web, Culqi solo cobra CUOTÉALO (decisión del dueño, 18/12/2026): la
 * tarjeta se cobra con el link de pago que el dueño crea en su Culqi Full
 * (src/lib/linkPago.js), así que la ventana de Culqi ya no la ofrece. Antes
 * (15/12/2026) iban tarjeta y Cuotéalo. Yape
 * y las billeteras con QR se apagaron para no pagar la comisión de Culqi: el
 * Yape se cobra directo al número del negocio (método «Yape» de Panel →
 * Pagos). PagoEfectivo ya estaba apagado (11/12/2026). Se apagan aquí y no en
 * el panel de Culqi para que la ventana nunca los enseñe.
 */
export function mediosDeCulqi(total, hayOrden) {
  const t = Number(total) || 0;
  return {
    tarjeta: false,
    yape: false,
    billetera: false,
    bancaMovil: false,
    agente: false,
    cuotealo: hayOrden && t >= MINIMO_CUOTEALO,
  };
}

/** Cuotéalo solo existe desde su mínimo: por debajo, Culqi no se ofrece en la web. */
export function hayCuotealo(conCulqi, total) {
  return Boolean(conCulqi) && (Number(total) || 0) >= MINIMO_CUOTEALO;
}

/**
 * La línea «Págalo en cuotas» junto al precio de la ficha (pedido del dueño,
 * 17/12/2026). Solo si Culqi está encendido y el precio llega al mínimo de
 * Cuotéalo: prometer cuotas que el pago no ofrece es publicidad engañosa (Ley
 * 29571). No dice cuánto sale cada cuota: las condiciones las pone el BCP.
 */
export function textoDeCuotas(conCulqi, precio) {
  return hayCuotealo(conCulqi, precio) ? 'Págalo en cuotas con Cuotéalo BCP' : '';
}
