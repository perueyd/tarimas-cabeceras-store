// Garantía de cada producto de un pedido (página /garantia, pedido del dueño,
// 06/12/2026).
//
// El plazo sale de la ficha del producto (especificación «Garantía», p. ej.
// «5 años» o «12 meses»). Empieza a contar el día de la ENTREGA, no el de la
// compra: es lo justo con quien recibe un mueble hecho a pedido días después.
// Si el producto no dice plazo, se muestra solo la garantía legal contra
// defectos de fabricación, que existe siempre (Código de Protección y Defensa
// del Consumidor, art. 20: no se puede pactar en contra).

/** «5 años» → 60, «12 meses» → 12, «1 año» → 12. Sin plazo reconocible: null. */
export function mesesDeGarantia(texto) {
  const m = String(texto || '').toLowerCase().match(/(\d+)\s*(año|anio|mes)/);
  if (!m) return null;
  const n = Number(m[1]);
  if (!n) return null;
  return m[2].startsWith('mes') ? n : n * 12;
}

/** Fecha (AAAA-MM-DD) en que empezó la garantía, o null si aún no se entregó. */
export function inicioDeGarantia(pedido = {}) {
  if (pedido.estado !== 'Entregado') return null;
  if (pedido.entregadoEn) return String(pedido.entregadoEn).slice(0, 10);
  // Pedidos entregados antes de que se anotara la fecha: la fecha de entrega
  // elegida al comprar («2026-11-30 · Tarde…») y, si no, la del pedido.
  const elegida = String(pedido.entrega || '').match(/\d{4}-\d{2}-\d{2}/);
  if (elegida) return elegida[0];
  return pedido.fecha ? String(pedido.fecha).slice(0, 10) : null;
}

/** Suma meses a una fecha AAAA-MM-DD, sin depender de la zona del navegador. */
export function sumarMeses(iso, meses) {
  const [a, m, d] = iso.split('-').map(Number);
  const f = new Date(Date.UTC(a, m - 1 + meses, d));
  // 31 de enero + 1 mes no puede caer en marzo: se queda en el último día.
  if (f.getUTCDate() !== d) f.setUTCDate(0);
  return f.toISOString().slice(0, 10);
}

/**
 * La garantía de un producto del pedido.
 * estado: 'vigente' | 'vencida' | 'por-entregar' | 'cancelado' | 'legal'
 */
export function garantiaDeItem(pedido, textoGarantia, hoyISO) {
  if (pedido.estado === 'Cancelado') return { estado: 'cancelado' };
  const meses = mesesDeGarantia(textoGarantia);
  const inicio = inicioDeGarantia(pedido);
  if (!meses) return { estado: inicio ? 'legal' : 'por-entregar', texto: '', inicio };
  if (!inicio) return { estado: 'por-entregar', texto: textoGarantia, meses };
  const hasta = sumarMeses(inicio, meses);
  return { estado: hoyISO <= hasta ? 'vigente' : 'vencida', texto: textoGarantia, meses, inicio, hasta };
}
