// Muebles personalizados: «Cotizar mi medida» (pedido del dueño, 08/12/2026).
//
// Habrá muebles EN SERIE (medidas fijas con precio, como las camas) y
// PERSONALIZADOS. Un personalizado se marca en el panel con «Se cotiza a
// medida» (`product.aMedida`). Si además no tiene ningún precio, se vende
// SOLO cotizando: la web no muestra precio ni deja comprarlo, y el cliente
// manda sus medidas por WhatsApp. No se muestra un precio que luego no se
// pueda cumplir (Ley 29571); el servidor, además, rechaza en el cobro todo lo
// que no tenga precio (priceOrder).

/** ¿Se puede pedir cotización de una medida propia? */
export function seCotiza(producto) {
  return Boolean(producto?.aMedida);
}

/** ¿Solo se cotiza (sin ninguna medida con precio para comprar directo)? */
export function soloSeCotiza(producto) {
  if (!seCotiza(producto)) return false;
  return !Object.values(producto.sizePricing || {}).some((v) => Number(v) > 0);
}

// Un mueble de casa no mide menos de 10 cm ni más de 6 m: fuera de eso casi
// seguro es un error de tecleo (metros en vez de centímetros, un cero de más).
const MINIMO_CM = 10;
const MAXIMO_CM = 600;

function leerCm(texto) {
  const limpio = String(texto ?? '').trim().replace(',', '.');
  if (!limpio) return null;
  const n = Number(limpio);
  return Number.isFinite(n) ? n : NaN;
}

/**
 * Revisa las medidas escritas por el cliente (en centímetros). Ancho y alto
 * son obligatorios; el fondo no (un panel de TV no lo necesita).
 * @returns {string|null} el problema, dicho para el cliente, o null si están bien.
 */
export function revisarMedidas({ ancho, alto, fondo } = {}) {
  const campos = [['ancho', ancho, true], ['alto', alto, true], ['fondo', fondo, false]];
  for (const [nombre, valor, obligatorio] of campos) {
    const n = leerCm(valor);
    if (n === null) {
      if (obligatorio) return `Escribe el ${nombre} en centímetros.`;
      continue;
    }
    if (Number.isNaN(n) || n < MINIMO_CM || n > MAXIMO_CM) {
      return `El ${nombre} va en centímetros, entre ${MINIMO_CM} y ${MAXIMO_CM} (por ejemplo 180 para 1.80 m).`;
    }
  }
  return null;
}

/** El mensaje de WhatsApp, ya escrito, con todo lo que el dueño necesita para cotizar. */
export function mensajeDeCotizacion({ producto, color, ancho, alto, fondo, nota, enlace }) {
  const medidas = [`ancho ${leerCm(ancho)} cm`, `alto ${leerCm(alto)} cm`];
  if (leerCm(fondo) !== null) medidas.push(`fondo ${leerCm(fondo)} cm`);
  return [
    `Hola, quiero cotizar el ${producto?.name || 'mueble'} a mi medida:`,
    `• Medidas: ${medidas.join(' × ')}`,
    color ? `• Color: ${color}` : null,
    String(nota || '').trim() ? `• Detalle: ${String(nota).trim().slice(0, 300)}` : null,
    enlace ? `${enlace}` : null,
  ]
    .filter(Boolean)
    .join('\n');
}

/** Enlace de WhatsApp con el mensaje escrito. */
export function enlaceDeCotizacion(whatsapp, mensaje) {
  const numero = String(whatsapp || '').replace(/\D/g, '');
  return `https://wa.me/${numero}?text=${encodeURIComponent(mensaje)}`;
}
