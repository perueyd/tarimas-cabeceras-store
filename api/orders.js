import { limpiarObservaciones } from '../src/lib/observaciones.js';
import { actualizarPedido, deleteOrder, hasDB, buscarPedido, listOrders, newOrderCode, notifySheet, redisCmd, saveOrder } from './_store.js';
import { priceOrder, s } from './_pricing.js';
import { getCatalog } from './_catalog.js';
import { registerPromoUsage, reservaDeCupon, sumarUso, validatePromo } from './_promo.js';
import { checkAdminAuth } from './_auth.js';
import { agregarAlHistorial } from './_historial.js';
import { clientIp, rateLimitRequest } from './_ratelimit.js';
import { calcularDescuentoAuto, comprobarMontoEsperado, mejorTotal } from './_ofertas-auto.js';
import { separarIGV } from './_impuestos.js';
import { partirPago } from '../src/lib/pedidos.js';
import { avisarError } from './_alertas.js';
import { leerDatosComprobante, revisarComprobante } from '../src/lib/documento.js';
import { referidoValido } from '../src/lib/servicios.js';
import { numeroDeComprobante } from '../src/lib/constancia.js';
import { METODO_CULQI } from './_cobro.js';
import { metodosActivos, sinContraEntrega } from '../src/lib/metodosPago.js';

const ESTADOS_VALIDOS = ['Pago por verificar', 'Pagado', 'Entregado', 'Cancelado'];
// 'Yape/Plin' queda solo para los pedidos antiguos: ahora se distinguen, porque
// la boleta debe decir con qué se pagó.
// El adelanto de un pedido contra entrega, o nada si el dueño no pide ninguno.
function adelantoDelPedido(montoFinal, storeConfig) {
  const { adelanto, saldo } = partirPago(montoFinal, storeConfig?.adelantoPorcentaje);
  return adelanto > 0 ? { adelanto, saldo } : {};
}

const METODOS_VALIDOS = ['Yape', 'Plin', 'Transferencia bancaria', ...Object.values(METODO_CULQI), 'Yape/Plin', 'Contra entrega', 'Link de pago'];
// Lo que puede mandar el pago para un pedido SIN cobro automático (el
// Checkout usa estos mismos nombres). Antes se guardaba cualquier texto, y un
// pedido sin pagar podía aparecer en el panel como «Tarjeta (Culqi)».
const METODOS_MANUALES = ['Yape', 'Plin', 'Transferencia bancaria', 'Contra entrega', 'Link de pago'];

// POST   -> registra un pedido (pagos manuales: Yape/Plin directo, transferencia).
// GET    -> ?code=  seguimiento público de UN pedido (sin datos sensibles, sin clave).
//        -> Authorization: Bearer <admin>  lista todos los pedidos del negocio (panel admin).
// PATCH  -> el dueño cambia estado y/o método de un pedido. Notifica la hoja + correo.
// DELETE -> el dueño elimina un pedido del panel.
export default async function handler(req, res) {
  if (req.method === 'POST') {
    if (await rateLimitRequest(`orders-post:${clientIp(req)}`, 15, 3600)) {
      return res.status(429).json({ error: 'Demasiados pedidos seguidos. Espera unos minutos o escríbenos por WhatsApp.' });
    }
    const body = req.body || {};
    const metodo = s(body.metodo, 40);
    const nombre = s(body.nombre, 120);
    const telefono = s(body.telefono, 30);
    if (!metodo || !nombre || !telefono) {
      return res.status(400).json({ error: 'Faltan datos del pedido (metodo, nombre, telefono).' });
    }
    if (!METODOS_MANUALES.includes(metodo)) {
      return res.status(400).json({ error: 'Elige una forma de pago válida.' });
    }
    // SEGURIDAD: el monto se recalcula desde el catálogo ACTUAL; se ignora el del navegador.
    const catalog = await getCatalog();
    const { products } = catalog;
    const priced = priceOrder(products, body.items);
    if (!priced) {
      return res.status(400).json({ error: 'El pedido contiene productos o tamaños inválidos.' });
    }
    // Contra entrega solo si está encendido Y todo lo del pedido lo acepta
    // (Panel → Pagos). El navegador ya lo esconde; esto impide saltárselo.
    if (metodo === 'Contra entrega') {
      const enPedido = (Array.isArray(body.items) ? body.items : []).map((i) => products.find((p) => p.id === i?.productId));
      const noAceptan = sinContraEntrega(enPedido);
      if (!metodosActivos(catalog.storeConfig?.paymentMethods).contraEntrega || noAceptan.length) {
        const nombres = noAceptan.map((p) => p?.name).filter(Boolean).join(', ');
        return res.status(400).json({
          error: `El pago contra entrega no está disponible${nombres ? ` para: ${nombres}` : ''}. Elige otra forma de pago.`,
        });
      }
    }

    // Código promocional (opcional): se revalida aquí, nunca se confía en el
    // descuento que mande el navegador. Si el código dejó de ser válido justo
    // en este instante (venció, se acabó), simplemente no se aplica — la
    // compra sigue, no se bloquea al cliente por eso.
    let promoCode = null;
    let promoDescuento = 0;
    const reserva = reservaDeCupon();
    const promoInput = s(body.promoCode, 30);
    if (promoInput) {
      const promoResult = await validatePromo(promoInput, priced.total);
      if (promoResult.valid) {
        // Se reserva el uso de forma atomica ANTES de aplicar el descuento:
        // si el cupon se agoto justo ahora, no se aplica.
        const reservado = await reserva.reservar(promoResult.promo);
        if (reservado) {
          promoDescuento = promoResult.descuento;
          promoCode = promoResult.promo.code;
        }
      }
    }

    // Los descuentos automáticos también valen para Yape/transferencia: antes
    // el pedido se guardaba al precio completo aunque el cliente viera otro.
    const { descuento: descuentoAuto } = await calcularDescuentoAuto(priced.items, priced.total, products);
    const { descuento, total: montoFinal, vieneDePromo } = mejorTotal(priced.total, promoDescuento, descuentoAuto);
    const descuentoDePromo = vieneDePromo;
    promoDescuento = descuento;
    // Ganó la oferta automática: el cupón no se usa, así que su uso se devuelve
    // y el pedido no lo nombra (si no, el panel le atribuía un descuento ajeno).
    if (!descuentoDePromo) {
      await reserva.liberar();
      promoCode = null;
    }

    // Si el precio no cuadra, el pedido no se crea y el uso tampoco se gasta.
    const control = comprobarMontoEsperado(montoFinal, body.montoMostrado);
    if (!control.ok) {
      await reserva.liberar();
      return res.status(409).json({ error: control.error });
    }

    // Datos del comprobante, revisados otra vez: lo que llega del navegador no
    // se cree sin comprobar (ver leerDatosComprobante).
    const datosComprobante = leerDatosComprobante(body);
    // Qué profesional aliado trajo a este cliente, si vino por su enlace.
    const referido = referidoValido(body.referido, catalog.partners);
    // Lo que el cliente quiso decirnos al comprar (opcional).
    const observaciones = limpiarObservaciones(body.observaciones);

    const order = {
      code: newOrderCode(),
      fecha: new Date().toISOString(),
      estado: 'Pago por verificar',
      metodo,
      monto: montoFinal,
      // El desglose se guarda CON el pedido, no se recalcula al mirarlo.
      // Si mañana cambia la tasa del IGV, los pedidos viejos deben seguir
      // mostrando el IGV que de verdad se les cobró, no el de hoy.
      base: separarIGV(montoFinal).base,
      igv: separarIGV(montoFinal).igv,
      promoCode,
      promoDescuento,
      // Contra entrega: cuánto adelantó y cuánto debe al recibir.
      //
      // Se calcula AQUÍ, con el porcentaje guardado en el panel, y nunca con
      // lo que mande el navegador: si no, cualquiera podría pedir un mueble de
      // mil soles declarando un adelanto de un sol.
      ...(metodo === 'Contra entrega' ? adelantoDelPedido(montoFinal, catalog.storeConfig) : {}),
      // Lo que hace falta para emitir la boleta o la factura en SUNAT.
      ...datosComprobante,
      ...(referido ? { referido } : {}),
      ...(observaciones ? { observaciones } : {}),
      nombre,
      email: s(body.email, 120),
      telefono,
      zona: s(body.zona, 60),
      direccion: s(body.direccion, 300),
      ubicacion: s(body.ubicacion, 200),
      entrega: s(body.entrega, 120),
      items: priced.items,
    };
    try {
      const saved = await saveOrder(order, { ownerEmail: s(catalog.storeConfig?.ownerEmail, 120) });
      // saveOrder no lanza si Redis falla: devuelve false. Sin este aviso el
      // pedido solo quedaba en los registros de Vercel y nadie se enteraba.
      if (!saved && hasDB) {
        await avisarError('pedido Yape/transferencia', `Pedido ${order.code} no se pudo guardar (está en los registros de Vercel)`);
      }
      // Solo se gasta el cupón si el descuento aplicado salió de él, y se
      // espera: en Vercel la función se congela tras responder.
      if (promoCode && descuentoDePromo) {
        await registerPromoUsage(promoCode).catch(() => {});
        // Deja constancia de quien uso el cupon: es lo que alimenta las
        // pestanas Historial de codigos y Analytics de ofertas, que hasta
        // ahora salian siempre vacias porque nadie escribia nada.
        await agregarAlHistorial(promoCode, { nombre, telefono, email: s(body.email, 120) }, montoFinal, descuento).catch(() => {});
      }
      // Ya compró: quita su carrito de la lista de "abandonados".
      if (hasDB && telefono) redisCmd(['HDEL', 'carritos:abandonados', telefono]).catch(() => {});
      return res.status(200).json({ ok: true, code: order.code, saved, monto: montoFinal, promoDescuento });
    } catch {
      console.log('PEDIDO (error BD, respaldo):', JSON.stringify(order));
      await avisarError('pedido Yape/transferencia', `Pedido ${order.code} no se pudo guardar (está en los registros de Vercel)`);
      return res.status(200).json({ ok: true, code: order.code, saved: false, monto: montoFinal, promoDescuento });
    }
  }

  if (req.method === 'GET') {
    // Seguimiento público: cualquier persona con el código puede ver el estado
    // (no requiere clave). Solo se devuelven campos no sensibles.
    if (req.query.code) {
      if (await rateLimitRequest(`orders-track:${clientIp(req)}`, 40, 600)) {
        return res.status(429).json({ error: 'Demasiadas búsquedas seguidas. Espera un momento.' });
      }
      const code = s(req.query.code, 30);
      if (!hasDB) {
        return res.status(501).json({ error: 'El seguimiento aún no está disponible.' });
      }
      // Busca por indice: no depende de cuantos pedidos haya acumulados.
      const found = await buscarPedido(code);
      if (!found) return res.status(404).json({ error: 'No encontramos un pedido con ese código.' });
      // Con el código se ve el pedido (qué se pidió, cuánto y en qué estado
      // está), que es lo que hace falta para el seguimiento y para la
      // constancia. NUNCA lo personal: ni nombre, ni teléfono, ni dirección, ni
      // DNI. Se arma campo por campo para que un dato nuevo del pedido no
      // salga publicado por descuido.
      return res.status(200).json({
        order: {
          code: found.code,
          estado: found.estado,
          fecha: found.fecha,
          entrega: found.entrega,
          monto: found.monto,
          metodo: found.metodo,
          promoDescuento: found.promoDescuento || 0,
          adelanto: found.adelanto,
          saldo: found.saldo,
          comprobante: found.comprobante || '',
          entregadoEn: found.entregadoEn || null,
          items: (found.items || []).map((i) => ({
            productId: i.productId,
            productName: i.productName,
            qty: i.qty,
            unitPrice: i.unitPrice,
            sizeId: i.sizeId,
            colorId: i.colorId,
            colorId2: i.colorId2,
            opciones: i.opciones,
          })),
        },
      });
    }

    if (!process.env.ORDERS_ADMIN_KEY) {
      return res.status(501).json({ error: 'Configura la variable ORDERS_ADMIN_KEY en Vercel para ver los pedidos.' });
    }
    const auth = await checkAdminAuth(req);
    if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
    try {
      const orders = await listOrders();
      if (orders === null) {
        return res.status(501).json({
          error: 'Base de datos no conectada. Agrega la integración gratuita "Upstash Redis" a tu proyecto en Vercel (Storage → Marketplace) y redepliega. Mientras tanto, los pedidos quedan en los logs de Vercel y en tu panel de Culqi.',
        });
      }
      return res.status(200).json({ orders });
    } catch (err) {
      console.error('PEDIDOS (no se pudieron leer):', err?.message);
      return res.status(500).json({ error: 'Error al leer los pedidos.' });
    }
  }

  // PATCH: el dueño cambia el estado, el método, la referencia (nº de
  // operación) o el DNI/RUC del cliente. La tienda ya no emite boletas: el
  // dueño las emite en su facturador con los datos que se ven en el pedido.
  if (req.method === 'PATCH') {
    const auth = await checkAdminAuth(req);
    if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
    if (!hasDB) return res.status(501).json({ error: 'Base de datos no conectada.' });
    const b = req.body || {};
    const code = s(b.code, 30);
    const estado = b.estado != null ? s(b.estado, 30) : null;
    const metodo = b.metodo != null ? s(b.metodo, 40) : null;
    const referencia = b.referencia != null ? s(b.referencia, 60) : null;
    const cambiaDocumento = b.docNumero != null;
    // El número de la boleta o factura que el dueño emitió en su facturador
    // (la tienda no emite: solo lo apunta para saber que ese pedido ya tiene
    // su comprobante legal). Vacío lo borra.
    const comprobante = b.comprobante != null ? numeroDeComprobante(b.comprobante) : null;
    if (comprobante === false) {
      return res.status(400).json({ error: 'Escribe el número como sale en el comprobante: serie, guion y número. Por ejemplo B001-123.' });
    }
    if (!code || (!estado && !metodo && referencia === null && !cambiaDocumento && comprobante === null)) {
      return res.status(400).json({ error: 'Datos inválidos (code y estado, metodo, referencia, documento o comprobante).' });
    }
    if (estado && !ESTADOS_VALIDOS.includes(estado)) {
      return res.status(400).json({ error: 'Estado inválido.' });
    }
    if (metodo && !METODOS_VALIDOS.includes(metodo)) {
      return res.status(400).json({ error: 'Método inválido.' });
    }
    let documento = {};
    if (cambiaDocumento) {
      documento = leerDatosComprobante(b);
      if (!documento.docNumero) {
        const tipo = b.docTipo === 'factura' ? 'factura' : 'boleta';
        return res.status(400).json({ error: revisarComprobante({ tipo, numero: s(b.docNumero, 15).trim(), razonSocial: s(b.razonSocial, 150), identidad: b.docIdentidad }) || 'Documento inválido.' });
      }
    }

    let estadoAnterior = null;
    const order = await actualizarPedido(code, (o) => {
      estadoAnterior = o.estado;
      if (estado) o.estado = estado;
      // La garantía empieza a contar el día de la entrega (página /garantia):
      // se anota la primera vez que el dueño marca el pedido como entregado.
      if (estado === 'Entregado' && !o.entregadoEn) o.entregadoEn = new Date().toISOString();
      if (metodo) o.metodo = metodo;
      if (referencia !== null) o.referencia = referencia;
      if (comprobante !== null) {
        if (comprobante) o.comprobante = comprobante;
        else delete o.comprobante;
      }
      if (cambiaDocumento) {
        delete o.razonSocial;
        Object.assign(o, documento);
      }
      return o;
    });
    if (!order) return res.status(404).json({ error: 'Pedido no encontrado.' });

    // Un pedido manual (Yape, Plin, transferencia) cancelado SIN pagar devuelve
    // el uso de su cupón: antes tres pedidos sin pagar agotaban un cupón de 3.
    // Las órdenes de Culqi lo devuelven solas (culqi-orden.js).
    if (estado === 'Cancelado' && estadoAnterior === 'Pago por verificar' && order.promoCode && !order.chargeId && !order.culqiOrderId) {
      await sumarUso(order.promoCode, -1);
      await registerPromoUsage(order.promoCode, -1).catch(() => {});
    }

    // Agrega una fila nueva a la hoja de Google (historial con fecha de cada
    // cambio de estado) y avisa al cliente por correo, si hay email.
    if (estado) {
      // Con await: en Vercel la función se congela al responder y la fila de
      // la hoja (y el correo al cliente) se perdían.
      await notifySheet({
        ...order,
        evento: 'actualizado',
        fecha: new Date().toISOString(), // fecha de ESTE cambio de estado, no la del pedido original
      }).catch(() => {});
    }
    return res.status(200).json({ ok: true, order });
  }

  // DELETE: el dueño elimina un pedido del panel (no borra la fila ya escrita en Sheets).
  if (req.method === 'DELETE') {
    const auth = await checkAdminAuth(req);
    if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
    if (!hasDB) return res.status(501).json({ error: 'Base de datos no conectada.' });
    const code = s(req.query.code, 30);
    if (!code) return res.status(400).json({ error: 'Falta el código del pedido.' });
    const ok = await deleteOrder(code);
    if (!ok) return res.status(404).json({ error: 'Pedido no encontrado.' });
    return res.status(200).json({ ok: true });
  }

  return res.status(405).json({ error: 'Método no permitido' });
}
