// Pedidos por fabricar y entregar, para el taller (pedido del dueño, 06/12/2026).
//
// El dueño quería ver los pedidos pendientes sin escribir la clave del panel.
// La lista del panel tiene nombre, teléfono, dirección y DNI: eso NO puede
// quedar abierto (Ley 29733). Aquí sale solo lo que hace falta para fabricar y
// entregar —distrito, modelo, medida, color, opciones, fecha y horario— y se
// abre con un ENLACE PRIVADO que el dueño genera en el panel (o lo cambia si se
// filtra). Ni monto, ni código del pedido, ni observaciones (el cliente puede
// escribir ahí su teléfono o su nombre).
//
// GET  cabecera X-Clave-Taller -> los pendientes (sin clave del panel)
//      La clave va en el «#» del enlace (/taller#k=…), que el navegador nunca
//      envía: así no queda en los registros de Vercel, ni en Google Analytics,
//      ni en el Referer. La página la manda aquí en una cabecera.
// POST admin                   -> crea un enlace nuevo; el anterior deja de servir

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { hasDB, listOrders, redisCmd } from '../_store.js';
import { checkAdminAuth } from '../_auth.js';
import { clientIp, rateLimitRequest } from '../_ratelimit.js';
import { s } from '../_pricing.js';

const CLAVE_REDIS = 'taller:enlace';
// Se guarda la huella, no la clave: quien lea la base no puede armar el enlace.
const huella = (k) => createHash('sha256').update(String(k)).digest('hex');
const PENDIENTES = ['Pago por verificar', 'Pagado'];
// Los planes de servicio se cobran con un producto oculto (src/lib/servicios.js):
// no hay nada que fabricar, así que no van a la lista del taller.
const esServicio = (i) => i.sizeId === 'servicio' || String(i.productId || '').startsWith('servicio-');

/**
 * «Av. Lima 123, Santiago De Surco (Ref: …)» → «Santiago De Surco». Nunca la calle.
 * Se corta en la ÚLTIMA « (Ref: » —la que pone el pago, con esa mayúscula—: el
 * cliente a veces escribe su propio «(ref: …)» dentro de la dirección, y cortar
 * en el primero enseñaba un trozo de la calle como si fuera el distrito.
 */
export function distritoDe(direccion = '', zona = '') {
  const texto = String(direccion);
  const corte = texto.lastIndexOf(' (Ref: ');
  const sinRef = (corte >= 0 ? texto.slice(0, corte) : texto).trim();
  const partes = sinRef.split(',').map((x) => x.trim()).filter(Boolean);
  return partes.length > 1 ? partes[partes.length - 1].slice(0, 60) : String(zona || '').slice(0, 60);
}

/** Lo que ve el taller de un pedido: lista cerrada, campo por campo. */
export function pedidoParaTaller(o) {
  return {
    estado: o.estado === 'Pagado' ? 'Pagado' : 'Pago por confirmar',
    fecha: o.fecha,
    entrega: String(o.entrega || '').slice(0, 120),
    distrito: distritoDe(o.direccion, o.zona),
    items: (o.items || []).filter((i) => !esServicio(i)).map((i) => ({
      productId: i.productId,
      productName: i.productName,
      qty: i.qty,
      sizeId: i.sizeId,
      colorId: i.colorId,
      colorId2: i.colorId2,
      opciones: Array.isArray(i.opciones) ? i.opciones.map((x) => ({ label: x.label, valor: x.valor })) : [],
    })),
  };
}

async function claveValida(k) {
  if (!k || k.length < 20) return false;
  const guardada = (await redisCmd(['GET', CLAVE_REDIS])).result;
  if (!guardada) return false;
  const a = Buffer.from(huella(k));
  const b = Buffer.from(String(guardada));
  return a.length === b.length && timingSafeEqual(a, b);
}

export default async function handler(req, res) {
  if (!hasDB) return res.status(501).json({ error: 'Base de datos no conectada.' });

  if (req.method === 'GET') {
    if (await rateLimitRequest(`taller:${clientIp(req)}`, 60, 600)) {
      return res.status(429).json({ error: 'Demasiadas consultas seguidas. Espera un momento.' });
    }
    if (!(await claveValida(s(req.headers?.['x-clave-taller'], 80)))) {
      return res.status(403).json({ error: 'Este enlace no es válido o ya fue cambiado. Pide el nuevo al dueño.' });
    }
    // La lista ENTERA (0 = sin tope): editar un pedido lo mueve al principio,
    // así que con un tope un pedido pagado y antiguo podía quedarse fuera sin
    // que nadie lo notara, y el taller no lo fabricaba.
    const pedidos = (await listOrders(0)) || [];
    const pendientes = pedidos
      .filter((o) => PENDIENTES.includes(o.estado))
      .map(pedidoParaTaller)
      .filter((p) => p.items.length > 0);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ pendientes });
  }

  if (req.method === 'POST') {
    const auth = await checkAdminAuth(req);
    if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
    const k = randomBytes(18).toString('base64url');
    await redisCmd(['SET', CLAVE_REDIS, huella(k)]);
    return res.status(200).json({ clave: k });
  }

  return res.status(405).json({ error: 'Método no permitido' });
}
