// Autenticación del panel de administrador — usada por todos los endpoints
// protegidos (catalog, orders, promo, reviews, reclamos, upload).
//
// Dos mejoras sobre comparar el string directo:
// 1. Comparación en tiempo constante (evita que alguien deduzca la clave
//    caracter por caracter midiendo cuánto tarda la respuesta).
// 2. Límite de intentos fallidos por IP (evita fuerza bruta contra la
//    clave). Solo cuenta los intentos FALLIDOS, así el uso normal del
//    panel (muchas peticiones válidas seguidas) nunca se ve afectado.
//
// La clave se acepta de dos formas: cabecera "Authorization: Bearer XXX"
// (la que usa el panel ahora) o "?key=XXX" en la URL (se mantiene por
// compatibilidad, pero ya no se usa desde el frontend — una clave en la URL
// puede quedar en logs del servidor).
import { createHash, timingSafeEqual } from 'crypto';
import { bump, clientIp, isOverLimit } from './_ratelimit.js';

const MAX_INTENTOS_FALLIDOS = 20;
const VENTANA_SEGUNDOS = 300; // 5 minutos

// La clave SOLO se acepta por cabecera. Antes también se leía de ?key= en la
// URL como respaldo, pero una clave en la URL termina copiada en los logs de
// acceso del servidor, en el historial del navegador y en la cabecera Referer
// al salir a otro sitio. Como el panel ya manda la cabecera, ese respaldo se
// eliminó.
function getProvidedKey(req) {
  const header = req.headers.authorization || req.headers.Authorization;
  if (header && header.startsWith('Bearer ')) return header.slice(7).trim();
  return '';
}

function safeEqual(a, b) {
  const ha = createHash('sha256').update(String(a)).digest();
  const hb = createHash('sha256').update(String(b)).digest();
  return timingSafeEqual(ha, hb);
}

// Devuelve { ok: true } o { ok: false, status, error } listo para responder.
export async function checkAdminAuth(req) {
  const adminKey = process.env.ORDERS_ADMIN_KEY;
  const rlKey = `auth-fail:${clientIp(req)}`;

  if (await isOverLimit(rlKey, MAX_INTENTOS_FALLIDOS)) {
    return { ok: false, status: 429, error: 'Demasiados intentos fallidos. Espera unos minutos e intenta de nuevo.' };
  }
  if (!adminKey) {
    return { ok: false, status: 401, error: 'Clave incorrecta.' };
  }

  const provided = getProvidedKey(req);
  if (!provided) {
    // Petición SIN clave: eso es "no autenticado", no "clave equivocada".
    // Antes también sumaba intento fallido, así que una página pública que
    // llamara por error a un endpoint de admin iba llenando el contador de la
    // IP del cliente hasta bloquear el panel real del dueño.
    return { ok: false, status: 401, error: 'Clave incorrecta.' };
  }
  if (!safeEqual(provided, adminKey)) {
    await bump(rlKey, VENTANA_SEGUNDOS);
    return { ok: false, status: 401, error: 'Clave incorrecta.' };
  }
  return { ok: true };
}

// La «llave del asistente» (pedido del dueño, 08/12/2026: «quiero que tú
// edites mi tienda sin que yo lo tenga que hacer»). Es una SEGUNDA llave, en
// la variable CLAVE_ASISTENTE de Vercel, para el asistente de IA que le
// ayuda con la tienda. Puede MENOS que la clave del panel, a propósito:
//
//   · leer la lista de errores (GET /api/errores), y
//   · crear o cambiar productos, categorías, colores, medidas y la vitrina
//     (POST /api/catalog, ver PERMITIDO_ASISTENTE en api/catalog.js).
//
// NO puede: ver pedidos ni datos de clientes, borrar nada, tocar los pagos
// (números de Yape, QR, llaves de Culqi), la configuración, las
// integraciones, los servicios ni los aliados. Todos esos sitios usan
// checkAdminAuth, que no acepta esta llave. Si se filtrara, el daño posible
// es un cambio en el catálogo, que se deshace con la copia de seguridad diaria.
//
// Va en su propia cabecera (X-Asistente-Key) y no en Authorization: así no
// se confunde con la clave del panel ni cuenta como intento fallido de ella.
// Se exigen 24 caracteres como mínimo: una llave corta se adivina.
// Para quitarle el acceso al asistente basta con borrar la variable en Vercel.
export const LARGO_MINIMO_ASISTENTE = 24;

export async function checkAsistenteAuth(req) {
  // Con la clave del panel también vale, y entonces sin límites.
  const header = req.headers.authorization || req.headers.Authorization;
  if (header) return checkAdminAuth(req);

  const clave = process.env.CLAVE_ASISTENTE || '';
  const dada = String(req.headers['x-asistente-key'] || '').trim();
  const rlKey = `asistente-fail:${clientIp(req)}`;
  if (await isOverLimit(rlKey, MAX_INTENTOS_FALLIDOS)) {
    return { ok: false, status: 429, error: 'Demasiados intentos fallidos. Espera unos minutos e intenta de nuevo.' };
  }
  if (clave.length < LARGO_MINIMO_ASISTENTE || !dada) {
    return { ok: false, status: 401, error: 'Clave incorrecta.' };
  }
  if (!safeEqual(dada, clave)) {
    await bump(rlKey, VENTANA_SEGUNDOS);
    return { ok: false, status: 401, error: 'Clave incorrecta.' };
  }
  return { ok: true, soloAsistente: true };
}
