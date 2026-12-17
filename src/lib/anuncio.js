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
 * Lo que se pinta: los mensajes (limpios, sin vacíos) y adónde lleva al
 * tocarla. `null` si no hay nada que mostrar.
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
  const enlace =
    whatsapp && numero
      ? `https://wa.me/${numero}?text=${encodeURIComponent('Hola, quiero pagar mi pedido con link de pago.')}`
      : null;
  return { mensajes: lista, enlace };
}

/** Páginas donde la franja estorba: el panel, el taller (privado) y la constancia (se imprime). */
export function mostrarFranja(pathname = '') {
  return !(pathname.startsWith('/panel') || pathname === '/taller' || pathname === '/constancia');
}
