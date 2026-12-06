import { limpiarObservaciones } from '../../src/lib/observaciones.js';
import { leerDatosComprobante } from '../../src/lib/documento.js';
import { NOMBRE_TIENDA } from '../../src/data/sitio.js';
import { esLlaveDePrueba, motivoParaNoCobrar } from '../../src/lib/culqiPrueba.js';
import { hasDB, newOrderCode, redisCmd, saveOrder, actualizarPedido, buscarPedido, apartarUnaVez } from '../_store.js';
import { s } from '../_pricing.js';
import { separarIGV } from '../_impuestos.js';
import { registerPromoUsage, sumarUso } from '../_promo.js';
import { agregarAlHistorial } from '../_historial.js';
import { clientIp, rateLimitRequest } from '../_ratelimit.js';
import { avisarError } from '../_alertas.js';
import { calcularCobro } from '../_cobro.js';

// Órdenes de pago de Culqi: PagoEfectivo (banca móvil, agentes y bodegas),
// billeteras con QR (Yape, Plin…) y Cuotéalo BCP.
//
// Según la guía de Culqi (docs.culqi.com → Órdenes de pago y Webhooks,
// consultada el 25/11/2026) estos medios NO dan un token para cobrar al
// momento: el cliente recibe un código (CIP) o un QR y paga DESPUÉS, a veces
// horas más tarde. Por eso:
//   1. «crear»: antes de abrir la ventana de pago, el servidor calcula el
//      monto (el mismo cálculo que la tarjeta, api/_cobro.js) y crea la orden
//      en Culqi con confirm: false, como pide la guía. Aún NO hay pedido en la
//      tienda: si el cliente termina pagando con tarjeta, esa orden se queda
//      sin usar y vence sola.
//   2. «registrar»: cuando el cliente generó su código o QR, el navegador lo
//      avisa y el pedido se guarda como «Pago por verificar».
//   3. El aviso de Culqi (webhook order.status.changed, culqi-webhook.js)
//      marca el pedido como «Pagado» cuando el dinero llega, o «Cancelado» si
//      la orden vence sin pagarse.
//
// El navegador nunca decide si se pagó: el estado siempre se consulta a Culqi
// con la llave privada.

const API = 'https://api.culqi.com/v2/orders';
// El CIP o el QR vale 24 horas (lo mismo que Culqi pone si no se le dice nada).
const VIGENCIA_SEGUNDOS = 24 * 60 * 60;
// Lo que queda guardado mientras el cliente decide cómo pagar.
const PENDIENTE = (id) => `culqi:orden:${id}`;
// Qué pedido de la tienda corresponde a cada orden de Culqi.
const PEDIDO_DE = (id) => `culqi:pedido:${id}`;
// Estado del cupón de cada orden: «apartado» = el uso está reservado.
const CUPON = (id) => `culqi:cupon:${id}`;
// Se crea una sola vez, cuando el uso se cuenta (pagó) O se devuelve (venció):
// así un aviso repetido no cuenta ni devuelve dos veces.
const CUPON_CERRADO = (id) => `culqi:cupon-cerrado:${id}`;
const TRES_DIAS = 3 * 24 * 60 * 60;
const UN_ANIO = 365 * 24 * 60 * 60;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' });
  const accion = String(req.query?.accion || req.body?.accion || '');
  const llave = process.env.CULQI_SECRET_KEY;
  if (!llave) return res.status(500).json({ error: 'El pago con Culqi no está configurado.' });
  const sinCobro = motivoParaNoCobrar(llave, process.env.VERCEL_ENV);
  if (sinCobro) return res.status(503).json({ error: sinCobro });
  if (!hasDB) return res.status(503).json({ error: 'Base de datos no disponible.' });

  if (accion === 'crear') return crear(req, res, llave);
  if (accion === 'registrar') return registrar(req, res, llave);
  if (accion === 'cambiar') return cambiar(req, res, llave);
  return res.status(400).json({ error: 'Acción desconocida.' });
}

async function crear(req, res, llave) {
  if (await rateLimitRequest(`culqi-orden:${clientIp(req)}`, 15, 600)) {
    return res.status(429).json({ error: 'Demasiados intentos de pago seguidos. Espera unos minutos.' });
  }
  const body = req.body || {};
  const cliente = datosDelCliente(body);
  if (!cliente.email) return res.status(400).json({ error: 'Falta el correo.' });

  const cobro = await calcularCobro(body);
  if (cobro.error) return res.status(cobro.status).json({ error: cobro.error });
  const amount = Math.round(cobro.montoFinal * 100);
  const code = newOrderCode();

  const [first_name = '', ...resto] = cliente.nombre.split(/\s+/);
  const respuesta = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${llave}` },
    body: JSON.stringify({
      amount,
      currency_code: 'PEN',
      description: `Pedido ${NOMBRE_TIENDA}`.slice(0, 80),
      order_number: code,
      client_details: {
        first_name: first_name || 'Cliente',
        last_name: resto.join(' ') || first_name || 'Cliente',
        email: cliente.email,
        phone_number: `+51${cliente.telefono.replace(/\D/g, '').slice(-9)}`,
      },
      expiration_date: Math.floor(Date.now() / 1000) + VIGENCIA_SEGUNDOS,
      // La guía de Culqi: para el Checkout la orden se crea sin confirmar.
      confirm: false,
      metadata: { pedido: code },
    }),
  });
  const orden = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok || orden?.object !== 'order') {
    await avisarError('orden Culqi', `Culqi no creó la orden: ${respuesta.status} · ${orden?.type || ''} · ${orden?.merchant_message || ''}`.slice(0, 300));
    return res.status(502).json({ error: 'No se pudieron preparar los pagos con PagoEfectivo o billeteras.' });
  }

  const pedido = {
    code,
    monto: amount / 100,
    base: separarIGV(amount / 100).base,
    igv: separarIGV(amount / 100).igv,
    ...leerDatosComprobante(body),
    promoCode: cobro.promoCode,
    promoDescuento: cobro.promoDescuento,
    descuentoDePromo: cobro.descuentoDePromo,
    ...(cobro.referido ? { referido: cobro.referido } : {}),
    ...cliente,
    items: cobro.items,
    ...(esLlaveDePrueba(llave) && { prueba: true }),
  };
  await redisCmd(['SET', PENDIENTE(orden.id), JSON.stringify(pedido)]);
  await redisCmd(['EXPIRE', PENDIENTE(orden.id), String(TRES_DIAS)]);
  return res.status(200).json({ orderId: orden.id, code });
}

async function registrar(req, res, llave) {
  const id = idDeOrden(req.body?.orderId);
  if (!id) return res.status(400).json({ error: 'Orden inválida.' });
  const resultado = await guardarPedidoDeOrden(id, llave);
  if (resultado.error) return res.status(resultado.status || 400).json({ error: resultado.error });
  const { pedido, orden } = resultado;
  return res.status(200).json({
    orderCode: pedido.code,
    estado: pedido.estado,
    monto: pedido.monto,
    cip: orden.payment_code || null,
    vence: orden.expiration_date || null,
    cuotealo: enlaceDeCuotealo(orden),
  });
}

/**
 * Si el cliente eligió Cuotéalo BCP, Culqi devuelve en la orden el enlace a la
 * página del BCP donde se termina el pago. Culqi la abre en una pestaña nueva
 * en el mismo instante en que la tienda pasa a /gracias, y el iPhone la
 * bloqueaba o la tapaba: el cliente veía un código de PagoEfectivo y nunca
 * llegaba al BCP (lo vio el dueño, 25/11/2026). Con el enlace, /gracias le
 * ofrece el botón para continuar. Solo se acepta https.
 */
export function enlaceDeCuotealo(orden) {
  try {
    const u = new URL(String(orden?.cuotealo || ''));
    return u.protocol === 'https:' ? u.href : null;
  } catch {
    return null;
  }
}

/**
 * El cliente quiere pagar de otra forma después de generar su código CIP o de
 * elegir Cuotéalo. Se ANULA la orden en Culqi (así ese código ya no se puede
 * pagar y nadie paga dos veces) y el pedido queda «Cancelado»; el navegador
 * vuelve al pago con el mismo carrito y crea un pedido nuevo.
 *
 * Pide el código del pedido además del id de la orden: el código es la
 * credencial del pedido (ver newOrderCode), así nadie anula órdenes ajenas.
 * Si Culqi ya cobró, no se anula nada. Culqi responde 204 al anular y la orden
 * pasa a «deleted» (comprobado con llaves de prueba el 27/11/2026).
 */
async function cambiar(req, res, llave) {
  if (await rateLimitRequest(`culqi-orden:${clientIp(req)}`, 15, 600)) {
    return res.status(429).json({ error: 'Demasiados intentos seguidos. Espera unos minutos.' });
  }
  const id = idDeOrden(req.body?.orderId);
  const code = String(req.body?.code || '').trim();
  if (!id || !code) return res.status(400).json({ error: 'Pedido inválido.' });
  const guardado = (await redisCmd(['GET', PEDIDO_DE(id)])).result;
  if (guardado !== code) return res.status(404).json({ error: 'No encontramos ese pedido.' });

  const orden = await leerOrden(id, llave);
  if (!orden) return res.status(502).json({ error: 'No pudimos consultar el pago. Intenta de nuevo en un momento.' });
  if (orden.state === 'paid') {
    return res.status(409).json({ error: 'Este pedido ya está pagado: no hace falta pagar de nuevo.' });
  }
  if (!['expired', 'deleted'].includes(orden.state)) {
    const r = await fetch(`${API}/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${llave}` } });
    if (!r.ok) {
      // Puede que el cliente acabe de pagar: se vuelve a mirar antes de rendirse.
      const otraVez = await leerOrden(id, llave);
      if (otraVez?.state === 'paid') {
        return res.status(409).json({ error: 'Este pedido ya está pagado: no hace falta pagar de nuevo.' });
      }
      await avisarError('orden Culqi', `No se pudo anular la orden ${id} (HTTP ${r.status})`);
      return res.status(502).json({ error: 'No pudimos anular el código de pago. Escríbenos por WhatsApp.' });
    }
  }
  const pedido = await actualizarPedido(code, (p) =>
    p.estado === 'Pago por verificar'
      ? { ...p, estado: 'Cancelado', nota: 'El cliente cambió la forma de pago: se anuló la orden de Culqi.' }
      : p
  );
  if (pedido?.estado === 'Cancelado') await devolverCupon(id, pedido);
  return res.status(200).json({ ok: true });
}

/** Solo ids con la forma de Culqi (ord_live_… / ord_test_…). */
export function idDeOrden(valor) {
  const v = String(valor || '').trim();
  return /^ord_(live|test)_[A-Za-z0-9]{6,40}$/.test(v) ? v : null;
}

/**
 * La orden tal como la tiene Culqi (consultada con la llave privada), o null
 * si Culqi no la conoce. Si Culqi está caído LANZA: no es lo mismo «esa orden
 * no existe» que «no pude preguntar», y el aviso tiene que poder reintentarse.
 */
export async function leerOrden(id, llave) {
  const r = await fetch(`${API}/${id}`, { headers: { Authorization: `Bearer ${llave}` } });
  if (r.status >= 500) throw new Error(`Culqi respondió ${r.status} al consultar la orden`);
  const orden = await r.json().catch(() => null);
  return r.ok && orden?.object === 'order' ? orden : null;
}

/**
 * Guarda en la tienda el pedido de una orden de Culqi, si todavía no está.
 * La usan el navegador (cuando el cliente generó su código) y el aviso de
 * Culqi (por si el cliente cerró la página antes). Nunca guarda dos veces.
 */
export async function guardarPedidoDeOrden(id, llave) {
  const orden = await leerOrden(id, llave);
  if (!orden) return { error: 'Culqi no reconoce esa orden.', status: 404 };
  // «created» = el cliente abrió la ventana pero aún no generó código: no es pedido.
  if (!['pending', 'paid'].includes(orden.state)) {
    return { error: 'La orden todavía no tiene un código de pago.', status: 409, orden };
  }

  const yaGuardado = (await redisCmd(['GET', PEDIDO_DE(id)])).result;
  if (yaGuardado) {
    const pedido = await buscarPedido(yaGuardado);
    if (pedido) return { pedido, orden, existia: true };
  }

  const pendiente = JSON.parse((await redisCmd(['GET', PENDIENTE(id)])).result || 'null');
  if (!pendiente) return { error: 'La orden venció o no es de esta tienda.', status: 404, orden };
  // El monto lo pone Culqi: si no coincide con el calculado, algo anda mal.
  if (Math.round(pendiente.monto * 100) !== orden.amount) {
    await avisarError('orden Culqi', `Monto distinto: pedido ${pendiente.code} S/ ${pendiente.monto} vs orden ${orden.amount / 100}`);
    return { error: 'El monto de la orden no coincide.', status: 409, orden };
  }

  // Se aparta la orden ANTES de guardar: el navegador y el aviso de Culqi
  // pueden llegar a la vez, los dos veían «aún no guardado» y el pedido se
  // guardaba dos veces (y el cupón se contaba dos veces).
  if (!(await apartarUnaVez(PEDIDO_DE(id), pendiente.code, UN_ANIO))) {
    for (let i = 0; i < 5; i++) {
      const pedido = await buscarPedido(pendiente.code);
      if (pedido) return { pedido, orden, existia: true };
      await new Promise((r) => setTimeout(r, 400));
    }
    return { error: 'Tu pedido se está registrando. Recarga la página en un momento.', status: 503, orden };
  }

  const { descuentoDePromo, ...datos } = pendiente;
  const pagado = orden.state === 'paid';
  const pedido = {
    ...datos,
    fecha: new Date().toISOString(),
    estado: pagado ? 'Pagado' : 'Pago por verificar',
    metodo: `${pendiente.prueba ? 'PRUEBA de Culqi · ' : ''}${enlaceDeCuotealo(orden) ? 'Cuotéalo BCP (Culqi)' : 'PagoEfectivo / billetera / Cuotéalo (Culqi)'}`,
    culqiOrderId: id,
    ...(orden.payment_code && { cip: orden.payment_code }),
  };
  const guardado = await saveOrder(pedido);
  if (!guardado) {
    // Se suelta la orden para que el siguiente intento (o aviso) pueda guardarlo.
    await redisCmd(['DEL', PEDIDO_DE(id)]).catch(() => {});
    await avisarError('orden Culqi', `No se guardó el pedido ${pedido.code} de la orden ${id}`);
    return { error: 'No pudimos registrar tu pedido. Escríbenos por WhatsApp.', status: 500, orden };
  }
  if (descuentoDePromo && pedido.promoCode) {
    await sumarUso(pedido.promoCode, 1);
    await redisCmd(['SET', CUPON(id), 'apartado', 'EX', String(TRES_DIAS)]);
  }
  if (pagado) await contarCupon(id, pedido);
  return { pedido, orden };
}

/**
 * Lo que dice el aviso de Culqi: «paid» → Pagado; «expired» o «deleted» →
 * Cancelado (solo si seguía «Pago por verificar»). Devuelve el pedido como
 * quedó, o null si la orden no es de esta tienda.
 *
 * LANZA un error si no se pudo consultar a Culqi o guardar: el aviso responde
 * 500 y Culqi lo repite. Antes respondía 200 y un pago que sí llegó se
 * quedaba «por verificar» para siempre.
 *
 * Culqi puede repetir el mismo aviso: nada de aquí cambia un pedido ya
 * entregado ni cuenta el cupón dos veces.
 */
export async function aplicarEstadoDeOrden(id, llave) {
  const orden = await leerOrden(id, llave);
  if (!orden) return null; // no es una orden de Culqi: aviso falso o de otra tienda
  if (orden.state === 'paid') {
    const r = await guardarPedidoDeOrden(id, llave);
    if (r.error) {
      if (r.status >= 500) throw new Error(r.error);
      return null;
    }
    let pedido = r.pedido;
    if (['Pago por verificar', 'Cancelado'].includes(pedido.estado)) {
      if (pedido.estado === 'Cancelado') {
        await avisarError('orden Culqi', `Llegó el pago de un pedido ya cancelado (${pedido.code}). Revisa si el cliente pagó dos veces.`);
      }
      pedido = await actualizarPedido(pedido.code, (p) =>
        ['Pago por verificar', 'Cancelado'].includes(p.estado) ? { ...p, estado: 'Pagado', pagadoEn: new Date().toISOString() } : p
      );
      if (!pedido) throw new Error(`No se pudo marcar pagado el pedido de la orden ${id}`);
    }
    await contarCupon(id, pedido);
    return pedido;
  }
  if (['expired', 'deleted'].includes(orden.state)) {
    const code = (await redisCmd(['GET', PEDIDO_DE(id)])).result;
    if (!code) return null;
    // Solo lo que seguía esperando el pago. Un pedido que el cliente canceló
    // al cambiar de forma de pago conserva su nota (no «venció sin pagarse»).
    const pedido = await actualizarPedido(code, (p) =>
      p.estado === 'Pago por verificar' ? { ...p, estado: 'Cancelado', nota: 'La orden de Culqi venció sin pagarse.' } : p
    );
    if (pedido?.estado === 'Cancelado') await devolverCupon(id, pedido);
    return pedido;
  }
  return null;
}

// El uso del cupón se cuenta una sola vez, cuando el dinero llegó y el
// descuento salió de él. El contador atómico ya se sumó al registrar.
async function contarCupon(id, pedido) {
  const estado = (await redisCmd(['GET', CUPON(id)])).result;
  // «1»: órdenes registradas antes de este cambio, cuyo uso aún no se sumó.
  if (estado !== 'apartado' && estado !== '1') return;
  if (!(await apartarUnaVez(CUPON_CERRADO(id), 'contado', TRES_DIAS))) return;
  if (estado === '1') await sumarUso(pedido.promoCode, 1);
  await registerPromoUsage(pedido.promoCode).catch(() => {});
  await agregarAlHistorial(pedido.promoCode, { nombre: pedido.nombre, telefono: pedido.telefono, email: pedido.email }, pedido.monto, pedido.promoDescuento).catch(() => {});
}

// La orden venció o se anuló sin pagarse: el uso apartado vuelve al cupón.
async function devolverCupon(id, pedido) {
  if ((await redisCmd(['GET', CUPON(id)])).result !== 'apartado') return;
  if (!(await apartarUnaVez(CUPON_CERRADO(id), 'devuelto', TRES_DIAS))) return;
  await sumarUso(pedido.promoCode, -1);
}

/** Los datos del cliente que manda el pago, limpios y con tope (como en create-charge.js). */
function datosDelCliente(body) {
  const observaciones = limpiarObservaciones(body.observaciones);
  return {
    email: s(body.email, 120),
    nombre: s(body.nombre, 120).trim(),
    telefono: s(body.telefono, 30),
    zona: s(body.zona, 60),
    direccion: s(body.direccion, 300),
    ubicacion: s(body.ubicacion, 200),
    entrega: s(body.entrega, 120),
    ...(observaciones ? { observaciones } : {}),
  };
}
