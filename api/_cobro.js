import { priceOrder, s } from './_pricing.js';
import { getCatalog } from './_catalog.js';
import { validatePromo } from './_promo.js';
import { calcularDescuentoAuto, comprobarMontoEsperado, mejorTotal } from './_ofertas-auto.js';
import { referidoValido } from '../src/lib/servicios.js';

/**
 * Cuánto se cobra por un pedido, calculado SIEMPRE en el servidor con el
 * catálogo actual: precio de cada producto, cupón, ofertas automáticas y el
 * control de que no se cobre más de lo que el cliente vio en pantalla.
 *
 * Lo usan los dos caminos de cobro de Culqi —el cargo con tarjeta o Yape
 * (create-charge.js) y las órdenes de PagoEfectivo, billeteras y Cuotéalo
 * (_rutas/culqi-orden.js)— para que nunca den un número distinto.
 *
 * @param body     lo que manda el navegador (items, promoCode, referido, montoMostrado)
 * @param reserva  si viene (reservaDeCupon()), el uso del cupón se reserva y se
 *                 devuelve en todos los caminos que no terminan en venta
 * @returns {{ error: string, status: number } | { items, montoFinal, promoCode, promoDescuento, descuentoDePromo, referido }}
 */
export async function calcularCobro(body = {}, { reserva } = {}) {
  const { products, partners } = await getCatalog();
  const priced = priceOrder(products, body.items);
  if (!priced) return { error: 'El pedido contiene productos o tamaños inválidos.', status: 400 };
  // Qué profesional aliado trajo a este cliente, si vino por su enlace.
  const referido = referidoValido(body.referido, partners);

  // Código promocional (opcional), revalidado aquí como en /api/orders.
  let promoCode = null;
  let promoDescuento = 0;
  const promoInput = s(body.promoCode, 30);
  if (promoInput) {
    const promoResult = await validatePromo(promoInput, priced.total);
    if (promoResult.valid && (!reserva || (await reserva.reservar(promoResult.promo)))) {
      promoDescuento = promoResult.descuento;
      promoCode = promoResult.promo.code;
    }
  }

  // Descuentos automáticos (flash sale, por cantidad, por categoría). Antes
  // solo se calculaban en el navegador: el pago mostraba el precio rebajado y
  // aquí se cobraba el completo.
  const { descuento: descuentoAuto } = await calcularDescuentoAuto(priced.items, priced.total, products);
  const { descuento, total: montoFinal, vieneDePromo } = mejorTotal(priced.total, promoDescuento, descuentoAuto);
  // Ganó la oferta automática: el cupón no se usa, así que su uso se devuelve.
  if (!vieneDePromo) await reserva?.liberar();

  // Nunca cobrar por encima de lo que el cliente vio en pantalla.
  const control = comprobarMontoEsperado(montoFinal, body.montoMostrado);
  if (!control.ok) {
    await reserva?.liberar();
    return { error: control.error, status: 409 };
  }

  return {
    items: priced.items,
    montoFinal,
    // Si ganó la oferta automática, el cupón no se aplicó: el pedido no lo nombra.
    promoCode: vieneDePromo ? promoCode : null,
    promoDescuento: descuento,
    descuentoDePromo: vieneDePromo,
    referido,
  };
}

// Nombres con que se guarda un cobro de Culqi en el pedido. Antes todos decían
// «Tarjeta/Yape (Culqi)» y el dueño no podía cuadrar su caja con lo que
// deposita Culqi (cada medio cobra otra comisión). Pedido del dueño, 08/12/2026.
export const METODO_CULQI = {
  tarjeta: 'Tarjeta (Culqi)',
  yape: 'Yape (Culqi)',
  dudoso: 'Tarjeta/Yape (Culqi)',
};

/**
 * ¿Con qué se pagó este cargo de Culqi? Solo se afirma «Yape» o «Tarjeta»
 * cuando la respuesta no deja dudas; si no, se deja el nombre de siempre
 * (nunca se inventa). No se pudo consultar la documentación de Culqi sobre el
 * formato (08/12/2026), así que se miran señales independientes:
 *   · Yape: el origen dice «yape» o el id del token empieza por «ype_».
 *   · Tarjeta: el origen trae datos de tarjeta (marca o los 6 primeros dígitos).
 * Si aparecen las dos, o ninguna, queda «Tarjeta/Yape (Culqi)».
 */
export function metodoDelCargo(cargo = {}, token = '') {
  const origen = cargo?.source || {};
  const yape = /yape/i.test(String(origen.type || '')) || /yape/i.test(String(origen.object || ''))
    || /^ype_/i.test(String(origen.id || token || ''));
  const tarjeta = Boolean(origen.iin?.card_brand || origen.iin?.bin || origen.card_number);
  if (yape && !tarjeta) return METODO_CULQI.yape;
  if (tarjeta && !yape) return METODO_CULQI.tarjeta;
  return METODO_CULQI.dudoso;
}
