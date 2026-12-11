// Medios de pago de Culqi que se ofrecen en la ventana de pago.

/**
 * Qué medios de Culqi se ofrecen para este monto. Límites de Culqi
 * (docs.culqi.com, 25/11/2026): billeteras con QR de S/ 6 a S/ 500 y
 * Cuotéalo desde S/ 100. Los que van por orden solo si la orden se creó.
 *
 * Culqi no crea órdenes (PagoEfectivo, billeteras, Cuotéalo) por menos de
 * S/ 6: lo responde la propia API («debe ser mayor o igual que 600»,
 * comprobado con llaves de prueba el 06/12/2026). Por debajo ni se pide.
 */
export const MINIMO_ORDEN = 6;

export function mediosDeCulqi(total, hayOrden, maxYape = 2000) {
  const t = Number(total) || 0;
  return {
    tarjeta: true,
    yape: t <= maxYape,
    billetera: hayOrden && t >= MINIMO_ORDEN && t <= 500,
    // PagoEfectivo («Banca móvil o internet» y «Agentes y bodegas») NO se
    // ofrece: decisión del dueño, 11/12/2026. Se apaga aquí y no en el panel
    // de Culqi para que la ventana nunca lo enseñe, cree o no la orden.
    bancaMovil: false,
    agente: false,
    cuotealo: hayOrden && t >= 100,
  };
}
