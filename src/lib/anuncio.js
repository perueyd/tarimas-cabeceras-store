// Franja de anuncio: la cinta fina arriba de toda la tienda (pedido del dueño,
// 17/12/2026: «que diga que aceptamos tarjeta de crédito, link de pago… para
// enganchar»). Se edita en Panel → Mi página → Página principal y se guarda
// dentro de `storeConfig.landing.anuncio`.
//
// Lo que promete tiene que ser verdad (Ley 29571): los mensajes de fábrica
// que hablan de tarjeta o cuotas solo salen si el pago con tarjeta (Culqi)
// está encendido en Panel → Pagos. Si el dueño lo apaga, la franja no sigue
// prometiendo algo que el pago ya no ofrece.

import { metodosActivos } from './metodosPago.js';

export const MENSAJES_DE_FABRICA = [
  '💳 Aceptamos tarjetas de crédito y débito',
  '📆 Paga en cuotas o con Cuotéalo BCP',
  '🔗 ¿Prefieres link de pago? Pídelo por WhatsApp',
];

// Un mensaje más largo no cabe en una línea del celular, y si salta a dos
// líneas la tienda entera se mueve arriba y abajo cada vez que cambia.
export const LARGO_MAXIMO = 50;

const HABLA_DE_TARJETA = /tarjeta|cuota|cuot[ée]alo|culqi/i;

/** Lo que la franja guardada en el panel tiene ahora (o la de fábrica). */
export function anuncioGuardado(storeConfig = {}) {
  const a = storeConfig.landing?.anuncio;
  return {
    activo: a?.activo ?? true,
    mensajes: Array.isArray(a?.mensajes) ? a.mensajes : MENSAJES_DE_FABRICA,
    whatsapp: a?.whatsapp ?? true,
  };
}

/**
 * Lo que se pinta: los mensajes (limpios, sin vacíos) y adónde lleva cada
 * uno al tocarlo (`destinos`, mismo orden). `null` si no hay nada que mostrar.
 */
export function anuncioParaMostrar(storeConfig = {}) {
  const { activo, mensajes, whatsapp } = anuncioGuardado(storeConfig);
  if (!activo) return null;
  const conTarjeta = metodosActivos(storeConfig.paymentMethods).culqi;
  const lista = mensajes
    .map((m) => String(m || '').trim().slice(0, LARGO_MAXIMO))
    .filter(Boolean)
    .filter((m) => conTarjeta || !HABLA_DE_TARJETA.test(m));
  if (!lista.length) return null;
  const numero = String(storeConfig.contacto?.whatsapp || storeConfig.whatsapp || '').replace(/\D/g, '');
  return { mensajes: lista, destinos: lista.map((m) => destinoDe(m, whatsapp ? numero : '')) };
}

const HABLA_DE_LINK = /link de pago/i;

/**
 * Adónde lleva cada mensaje al tocarlo (pedido del dueño, 17/12/2026: que
 * cada uno lleve a su sitio). Tarjeta y cuotas → a la tienda, a elegir qué
 * comprar. Link de pago → WhatsApp pidiendo el link. Cualquier otro (p. ej.
 * «Nuevo: chapas y cerraduras») → WhatsApp citando ese mensaje, para que el
 * dueño sepa de qué le hablan. Sin WhatsApp, esos dos no llevan a ningún lado.
 */
export function destinoDe(mensaje, numero = '') {
  if (!HABLA_DE_LINK.test(mensaje) && HABLA_DE_TARJETA.test(mensaje)) {
    return { href: '/tienda', interno: true, accion: 'Ver productos' };
  }
  if (!numero) return null;
  const texto = HABLA_DE_LINK.test(mensaje)
    ? 'Hola, quiero pagar mi pedido con link de pago.'
    : `Hola, vi en su página: «${mensaje.replace(/^[^\p{L}\p{N}]+/u, '')}». ¿Me dan más información?`;
  return { href: `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`, interno: false, accion: 'Escríbenos' };
}

/** Páginas donde la franja estorba: el panel, el taller (privado) y la constancia (se imprime). */
export function mostrarFranja(pathname = '') {
  return !(pathname.startsWith('/panel') || pathname === '/taller' || pathname === '/constancia');
}
