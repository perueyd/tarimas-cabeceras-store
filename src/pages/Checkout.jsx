import { useEffect, useMemo, useRef, useState } from 'react';
import { NOMBRE_TIENDA } from '../data/sitio.js';
import { horariosDeReparto, primerDiaDeEntrega, reglaDelPedido, reglasDeEntrega, textoDePlazo, tipoDeEntrega } from '../lib/entrega.js';
import { diaLima } from '../lib/lima.js';
import { MAX_OBSERVACIONES } from '../lib/observaciones.js';
import { correoCorporativo, enlaceCorreoCorporativo } from '../lib/contacto.js';
import { partirPago } from '../lib/pedidos.js';
import { Link, useNavigate } from 'react-router-dom';
import ResumenDelPedido from '../components/ResumenDelPedido.jsx';
import MapPicker from '../components/MapPicker.jsx';
import LocationSearch from '../components/LocationSearch.jsx';
import { useCart } from '../context/CartContext.jsx';
import { useCatalog } from '../context/CatalogContext.jsx';
import { trackBeginCheckout, trackPurchase } from '../lib/analytics.js';
import { vencida } from '../lib/vencimiento.js';
import { DOCUMENTOS_BOLETA, revisarComprobante } from '../lib/documento.js';
import { billetera, metodosActivos, sinContraEntrega } from '../lib/metodosPago.js';
import { useMeta } from '../lib/meta.js';
import { esLineaDeServicio, referidoActual } from '../lib/servicios.js';
import { codigoDelLive } from '../lib/live.js';
import { conRecarga } from '../lib/cargarPieza.js';
import { esLlaveDePrueba } from '../lib/culqiPrueba.js';
import { CON_LINK_DE_PAGO } from '../lib/mediosAceptados.js';
import { METODO_LINK_DE_PAGO, mensajePedidoConLink } from '../lib/linkPago.js';
import { hayCuotealo, mediosDeCulqi, MINIMO_CUOTEALO } from '../lib/mediosCulqi.js';
import { fechaLegible, primerCampoQueFalta } from '../lib/camposCheckout.js';
import { borrarParaCambiar, guardarParaCambiar, leerParaCambiar } from '../lib/cambiarPago.js';
import { reportarError } from '../lib/reportarError.js';

// El listado de distritos del Perú (1892 lugares) se carga aparte del bundle
// principal — solo el checkout lo necesita, así no pesa en el resto de la web.
function useUbigeo() {
  const [data, setData] = useState(null);
  useEffect(() => {
    conRecarga(() => import('../data/ubigeoPeru.js'))().then(setData).catch(() => {});
  }, []);
  return data;
}

const CULQI_PUBLIC_KEY = import.meta.env.VITE_CULQI_PUBLIC_KEY;
const CULQI_DE_PRUEBA = esLlaveDePrueba(CULQI_PUBLIC_KEY);

/** Cuántas cuotas eligió el cliente en la ventana de Culqi (0 o 1 = al contado). */
function cuotasDelToken(token) {
  const n = Number(token?.metadata?.installments ?? token?.installments ?? 0);
  return Number.isInteger(n) && n > 1 ? n : 0;
}

/** Correo, nombre y apellido para el Checkout de Culqi (el apellido es lo que sigue al primer nombre). */
function clienteParaCulqi(form) {
  const [firstName = '', ...resto] = String(form.nombre || '').trim().split(/\s+/);
  return { email: form.email, ...(firstName && { firstName }), ...(resto.length && { lastName: resto.join(' ') }) };
}

// Solo en la versión de PRUEBA: el motivo técnico de Culqi se ve en pantalla,
// para no tener que ir a buscarlo al panel. A un cliente real nunca se le muestra.
function detalleDePrueba(donde, e = {}) {
  if (!CULQI_DE_PRUEBA) return '';
  const partes = [e?.object, e?.type, e?.code, e?.decline_code, e?.action_code, e?.merchant_message].filter(Boolean);
  return ` [Detalle de prueba (${donde}): ${partes.join(' · ') || 'Culqi no dio detalle'}]`;
}

// Lo máximo que Yape deja pagar de una vez, según la documentación de Culqi
// (pagos online con Yape: solo en soles y hasta S/ 2000).
//
// POR QUÉ IMPORTA AQUÍ: dos unidades del mueble más caro del catálogo
// (S/ 1200) ya pasan ese tope, y la página "Armar dormitorio" invita justo a
// llevarse tarima, cabecera y colchón juntos. Sin esto, a esos clientes
// —los que más gastan— la ventana de Culqi les ofrecería pagar con Yape y el
// cobro se caería sin explicación. Por encima del tope se ofrece solo tarjeta,
// que no tiene ese límite, y se dice por qué.

// Respaldo si el negocio aún no guardó su propia fila de confianza (o si
// guardó una configuración de portada de antes de que existiera este campo).
const CONFIANZA_DEFAULT = [
  { icono: '🚚', texto: 'Entrega a tu casa' },
  { icono: '🔒', texto: 'Compra 100% segura' },
  { icono: '💬', texto: 'Ayuda por WhatsApp' },
];

// La fecha mínima y los horarios de hoy los decide la regla de entrega de lo
// que hay en el carrito (src/lib/entrega.js): no es la misma para una
// cabecera que para una tarima.

export default function Checkout() {
  useMeta({ titulo: 'Finalizar compra', descripcion: 'Completa tus datos de envío y elige cómo pagar.' });

  const { items, totalAmount, clearCart } = useCart();
  const { storeConfig, currencyFormatter, getColorById, getSizeById, getProductById, loaded: catalogoListo } = useCatalog();
  // El campo del cupón se puede ocultar desde el panel mientras no haya
  // códigos en circulación.
  // Quien viene de registrarse en un live trae su código: se le deja ya
  // escrito, y el campo se enseña aunque el dueño lo tenga oculto para el
  // resto — si no, tendría un código y ningún sitio donde ponerlo.
  // Volviendo de «Cambiar forma de pago», el cupón que ya tenía aplicado: sin
  // esto volvía al pago sin descuento y veía un total más alto.
  const [cuponDeVuelta] = useState(() => (leerParaCambiar()?.volver ? leerParaCambiar().promo || '' : ''));
  const [codigoTraido] = useState(() => codigoDelLive() || cuponDeVuelta);
  const mostrarCupon = storeConfig?.mostrarCupon !== false || Boolean(codigoTraido);
  const navigate = useNavigate();
  // Array.isArray, no ".length ? ...": una lista vacía significa que el
  // dueño la quitó a propósito — no debe "revivir" con el respaldo (mismo
  // criterio que se usa para no ignorar un catálogo real que quedó vacío).
  const confianza = Array.isArray(storeConfig.landing?.confianza) ? storeConfig.landing.confianza : CONFIANZA_DEFAULT;
  const [zona, setZona] = useState('lima'); // 'lima' | 'provincia'
  // Un plan de servicio se paga por este mismo camino, pero no es un mueble:
  // ni se fabrica ni se "entrega". Estas dos marcas solo cambian los textos
  // que serían falsos para un servicio; el precio y el cobro no las miran.
  const hayServicio = items.some(esLineaDeServicio);
  const soloServicios = hayServicio && items.every(esLineaDeServicio);
  // Los servicios se coordinan por WhatsApp: no cuentan para la fecha de entrega.
  const reglaEntrega = reglaDelPedido(
    reglasDeEntrega(storeConfig),
    items.filter((i) => !esLineaDeServicio(i)).map((i) => tipoDeEntrega(getProductById(i.productId)))
  );
  const [form, setForm] = useState(() => ({
    nombre: '',
    email: '',
    telefono: '',
    direccion: '',
    distrito: '',
    referencia: '',
    observaciones: '',
    departamento: '',
    provincia: '',
    entregaFecha: '',
    entregaHorario: '',
    // Datos para el comprobante. Sin esto no se puede emitir la boleta ni la
    // factura, y emitirla es obligatorio al cobrar IGV.
    docTipo: 'boleta',
    docIdentidad: 'DNI',
    docNumero: '',
    razonSocial: '',
    // Volviendo de «Cambiar forma de pago»: el mismo formulario de antes.
    ...(leerParaCambiar()?.volver ? leerParaCambiar().form : {}),
  }));
  const [ubicacion, setUbicacion] = useState(() => (leerParaCambiar()?.volver ? leerParaCambiar().ubicacion : null)); // {lat, lng} del mapa
  // La copia ya se usó: se borra para que no vuelva a rellenar otro pedido.
  useEffect(() => {
    if (leerParaCambiar()?.volver) borrarParaCambiar();
  }, []);
  const [metodoPago, setMetodoPago] = useState('culqi'); // 'culqi' | 'yape' | 'plin' | 'transferencia'
  const [status, setStatus] = useState('idle'); // idle | paying | error

  // Métodos de pago activos según lo que configuró el dueño en el panel
  // (ver src/lib/metodosPago.js). Yape y Plin van por separado para que la
  // boleta diga con cuál se pagó.
  // En una versión de PRUEBA (llave pk_test_) la tarjeta se ofrece aunque esté
  // apagada en el panel: el panel lo comparten la tienda real y la de prueba, y
  // encenderla allí la mostraría también a los clientes, sin llave para cobrar.
  const pm = { ...metodosActivos(storeConfig.paymentMethods), ...(CULQI_DE_PRUEBA && { culqi: true }) };
  // En la web Culqi solo cobra Cuotéalo, que pide un mínimo: por debajo no se ofrece.
  if (!hayCuotealo(pm.culqi, totalAmount)) pm.culqi = false;
  // Contra entrega solo si TODO lo del carrito lo acepta (Panel → Pagos).
  const productosSinContraEntrega = pm.contraEntrega
    ? sinContraEntrega(items.map((i) => getProductById(i.productId) || {}))
    : [];
  if (productosSinContraEntrega.length) pm.contraEntrega = false;
  const metodosDisponibles = [
    { key: 'culqi', title: 'Cuotéalo BCP', subtitle: 'Compra ahora y paga en cuotas con el BCP · Se confirma solo' },
    { key: 'yape', title: 'Yape', subtitle: 'Escanea el QR o envía al número' },
    { key: 'plin', title: 'Plin', subtitle: 'Escanea el QR o envía al número' },
    { key: 'transferencia', title: 'Transferencia', subtitle: 'Cuenta bancaria' },
    { key: 'linkPago', title: 'Link de pago', subtitle: 'Por WhatsApp: tarjeta, Apple Pay, Google Pay, Yape o Plin' },
    { key: 'contraEntrega', title: 'Pago contra entrega', subtitle: 'Pagas al recibir tu pedido' },
  ].filter((m) => pm[m.key]);
  // Cómo se registra cada método en el pedido (y luego en la boleta).
  const METODO_PEDIDO = { yape: 'Yape', plin: 'Plin', transferencia: 'Transferencia bancaria', contraEntrega: 'Contra entrega', linkPago: METODO_LINK_DE_PAGO };
  const cuentaDirecta = metodoPago === 'yape' || metodoPago === 'plin' ? billetera(storeConfig, metodoPago) : null;

  useEffect(() => {
    if (metodosDisponibles.length && !metodosDisponibles.some((m) => m.key === metodoPago)) {
      setMetodoPago(metodosDisponibles[0].key);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeConfig.paymentMethods, productosSinContraEntrega.length, pm.culqi]);
  const [errorMsg, setErrorMsg] = useState('');

  // Código de descuento (opcional) — se valida contra el servidor, nunca se
  // confía en un descuento calculado solo en el navegador.
  const [promoInput, setPromoInput] = useState(codigoTraido);
  const [promo, setPromo] = useState(null); // { code, descuento, tipo, valor }
  const [promoMsg, setPromoMsg] = useState('');
  const [promoLoading, setPromoLoading] = useState(false);
  const [descuentosAuto, setDescuentosAuto] = useState([]); // descuentos automáticos aplicados

  // Calcula descuentos automáticos (por cantidad, categoría, etc)
  useEffect(() => {
    if (items.length === 0) {
      setDescuentosAuto([]);
      return;
    }

    // Información del carrito para validar descuentos automáticos.
    // La categoría se busca en el catálogo por productId: los artículos del
    // carrito NO guardan ese dato, así que `i.category` era siempre undefined
    // y las ofertas por categoría nunca se veían en pantalla — aunque el
    // servidor sí las aplicaba al cobrar. Ahora los dos miran lo mismo.
    const cartInfo = {
      cantidadItems: items.reduce((sum, i) => sum + i.qty, 0),
      categorias: [
        ...new Set(items.map((i) => getProductById(i.productId)?.category).filter(Boolean)),
      ],
    };

    // Fetch descuentos automáticos desde el servidor
    fetch(`/api/ofertas`)
      .then((r) => r.json())
      .then((data) => {
        const ofertas = data.ofertas || [];
        const aplicables = [];

        for (const oferta of ofertas) {
          if (!oferta.activo) continue;
          if (oferta.vence && vencida(oferta.vence)) continue;

          let aplica = false;
          let razon = '';

          if (oferta.tipo === 'flash-sale') {
            aplica = true;
            razon = '🎉 Flash Sale';
          } else if (oferta.tipo === 'cantidad') {
            if (cartInfo.cantidadItems >= (oferta.cantidadMinima || 2)) {
              aplica = true;
              razon = `${cartInfo.cantidadItems}+ items`;
            }
          } else if (oferta.tipo === 'categoria') {
            if (cartInfo.categorias.includes(oferta.categoria)) {
              aplica = true;
              razon = `Categoría: ${oferta.categoria}`;
            }
          }

          if (aplica) {
            let descuento;
            if (oferta.tipoDesc === 'monto') {
              descuento = Math.max(Number(oferta.valor) || 0, 0);
            } else {
              const pct = Math.min(Math.max(Number(oferta.valor) || 0, 0), 100);
              descuento = totalAmount * (pct / 100);
            }
            descuento = Math.round(Math.min(descuento, totalAmount) * 100) / 100;
            aplicables.push({ id: oferta.id, tipo: oferta.tipo, valor: oferta.valor, descuento, razon });
          }
        }

        setDescuentosAuto(aplicables);
      })
      .catch(() => {});
    // getProductById se recrea en cada render del contexto, así que no se pone
    // como dependencia: metería el efecto en un bucle. Lo que importa es que se
    // vuelva a calcular cuando cambia el carrito — y cuando llega el catálogo
    // real: abriendo /checkout directamente, al principio solo están los 4
    // productos de ejemplo y las ofertas por categoría no se veían, aunque el
    // servidor sí las cobraba.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, totalAmount, catalogoListo]);

  const descuentoTotal = Math.max(
    ...[promo?.descuento || 0, ...descuentosAuto.map((d) => d.descuento)],
    0
  );
  const totalConDescuento = Math.max(totalAmount - descuentoTotal, 0);

  // Contra entrega: cuánto se adelanta y cuánto queda para el día de la
  // entrega. Es solo para ENSEÑARLO — el importe que vale es el que recalcula
  // el servidor al registrar el pedido, igual que el precio.
  const { adelanto, saldo } = partirPago(totalConDescuento, storeConfig.adelantoPorcentaje);
  const cuentaAdelanto = adelanto > 0 ? billetera(storeConfig, 'yape') : null;

  // Listas buscables de lugares (Lima Metropolitana + Callao para el flujo
  // Lima; los 1892 distritos del Perú para Provincia).
  const ubigeo = useUbigeo();
  const limaOptions = useMemo(
    () => (ubigeo ? ubigeo.LIMA_DISTRITOS.map((d) => ({ value: d, label: d })) : []),
    [ubigeo]
  );
  const nacionalOptions = useMemo(
    () =>
      ubigeo
        ? ubigeo.UBIGEO_PERU.map(([distrito, provincia, departamento]) => ({
            value: `${distrito}|${provincia}|${departamento}`,
            label: distrito,
            sub: `${provincia}, ${departamento}`,
            distrito,
            provincia,
            departamento,
          }))
        : [],
    [ubigeo]
  );

  // Traduce la selección del buscador de lugares (LocationSearch) a los campos
  // del formulario, que en otras partes se actualizan con handleChange(e).
  function setLimaDistrito(option) {
    setForm((prev) => ({ ...prev, distrito: option.label }));
  }

  // El GPS (MapPicker "Usar mi ubicación actual") devuelve un nombre de lugar
  // en texto libre — lo buscamos en nuestra lista de distritos de Lima para
  // completar el campo solo. Si no coincide con ninguno, no se toca el campo
  // y el cliente lo elige a mano (sigue siendo editable siempre).
  function normalizarTexto(str) {
    return str
      .normalize('NFD')
      .replace(new RegExp('[\\u0300-\\u036f]', 'g'), '')
      .toLowerCase()
      .trim();
  }
  function handleGeoDistrito(nombreDetectado) {
    const objetivo = normalizarTexto(nombreDetectado);
    const match = limaOptions.find((o) => normalizarTexto(o.label) === objetivo);
    if (match) setLimaDistrito(match);
  }

  function setNacionalUbicacion(option) {
    setForm((prev) => ({
      ...prev,
      distrito: option.distrito,
      provincia: option.provincia,
      departamento: option.departamento,
    }));
  }

  async function aplicarPromo() {
    const code = promoInput.trim();
    if (!code) return;
    setPromoLoading(true);
    setPromoMsg('');
    // El total con el que se pregunta, no el de cuando llega la respuesta: si
    // el cliente cambió la cantidad entretanto, el efecto de abajo ve la
    // diferencia y vuelve a calcular (antes se quedaba el descuento viejo).
    const totalPreguntado = totalAmount;
    try {
      const res = await fetch(`/api/promo?validar=${encodeURIComponent(code)}&total=${totalPreguntado}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Código no válido.');
      setPromo({ code: data.code, descuento: data.descuento, tipo: data.tipo, valor: data.valor });
      totalDelCupon.current = totalPreguntado;
      setPromoMsg(`✓ Código "${data.code}" aplicado: -${currencyFormatter.format(data.descuento)}`);
    } catch (err) {
      setPromo(null);
      setPromoMsg(err.message);
    } finally {
      setPromoLoading(false);
    }
  }

  useEffect(() => {
    if (cuponDeVuelta) aplicarPromo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // El descuento del cupón se calcula con el total del momento en que se
  // aplicó. Si el cliente cambia la cantidad desde «Tu pedido», se vuelve a
  // pedir al servidor: si no, la pantalla enseñaría un descuento viejo y el
  // cobro no cuadraría con lo mostrado.
  const totalDelCupon = useRef(totalAmount);
  useEffect(() => {
    if (!promo || totalDelCupon.current === totalAmount) return;
    totalDelCupon.current = totalAmount;
    let vigente = true;
    fetch(`/api/promo?validar=${encodeURIComponent(promo.code)}&total=${totalAmount}`)
      .then((r) => r.json().then((data) => ({ ok: r.ok, data })))
      .then(({ ok, data }) => {
        if (!vigente) return;
        if (ok) {
          setPromo({ code: data.code, descuento: data.descuento, tipo: data.tipo, valor: data.valor });
          setPromoMsg(`✓ Código "${data.code}" aplicado: -${currencyFormatter.format(data.descuento)}`);
        } else {
          setPromo(null);
          setPromoMsg(data?.error || 'El código ya no aplica a este pedido.');
        }
      })
      .catch(() => {});
    return () => {
      vigente = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totalAmount, promo]);

  function quitarPromo() {
    setPromo(null);
    setPromoInput('');
    setPromoMsg('');
  }

  useEffect(() => {
    if (items.length === 0) navigate('/carrito');
    else trackBeginCheckout(totalAmount);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Recuperación de carritos: en cuanto el cliente tenga nombre y teléfono,
  // guardamos su carrito por si no llega a pagar (el dueño puede escribirle).
  // Es de fondo y silencioso: si falla, no afecta la compra. Se borra solo
  // cuando el pedido se concreta (lo hace el servidor).
  useEffect(() => {
    if (!form.nombre.trim() || form.telefono.trim().length < 6 || items.length === 0) return undefined;
    const t = setTimeout(() => {
      fetch('/api/carritos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nombre: form.nombre,
          telefono: form.telefono,
          items: items.map((i) => ({ productName: i.productName, qty: i.qty })),
          total: totalAmount,
        }),
      }).catch(() => {});
    }, 1500);
    return () => clearTimeout(t);
  }, [form.nombre, form.telefono, items, totalAmount]);

  // El callback de Culqi tiene que ver SIEMPRE los datos más recientes. Antes
  // se registraba dentro de un efecto con dependencias [form, totalAmount,
  // ubicacion], que no incluían `promo` ni los descuentos automáticos: al
  // aplicar un cupón el efecto no se volvía a ejecutar, así que Culqi seguía
  // llamando a la versión vieja de procesarPago — se cobraba el total SIN
  // descuento y el cupón no llegaba al servidor.
  //
  // Con una referencia que se actualiza en cada render, la respuesta de Culqi
  // (alTerminarCulqi, que se engancha al abrir la ventana) siempre invoca la
  // versión actual, aunque el cliente cambie algo con la ventana abierta.
  const procesarPagoRef = useRef(procesarPago);
  useEffect(() => { procesarPagoRef.current = procesarPago; });

  /** La huella del dispositivo para el antifraude de Culqi; si no se puede, se cobra sin ella. */
  async function huellaDelDispositivo() {
    try {
      if (!window.Culqi3DS) return null;
      window.Culqi3DS.publicKey = CULQI_PUBLIC_KEY;
      // Con un tope: si el antifraude tarda (red lenta, un bloqueador), se
      // cobra sin la huella en vez de dejar al cliente esperando para siempre.
      return await Promise.race([window.Culqi3DS.generateDevice(), new Promise((r) => setTimeout(() => r(null), 6000))]);
    } catch {
      return null;
    }
  }

  /**
   * Abre la ventana de Culqi 3DS para que el titular confirme la compra con
   * su banco. Devuelve los parámetros que hay que mandar en el segundo cobro;
   * si el cliente no la completa, falla con un mensaje para él.
   */
  function verificarConElBanco(token) {
    return new Promise((resolver, rechazar) => {
      const c3ds = window.Culqi3DS;
      if (!c3ds) {
        rechazar(new Error('Tu banco pide verificar esta compra y no se pudo abrir la verificación. Recarga la página e intenta de nuevo.'));
        return;
      }
      // Si el cliente cierra la ventana del banco, la librería no avisa: sin
      // este tope el botón se quedaba en «Procesando pago...» para siempre.
      const tope = setTimeout(() => {
        window.removeEventListener('message', alResponder);
        rechazar(new Error('No se completó la verificación con tu banco. Puedes intentarlo de nuevo.'));
      }, 5 * 60 * 1000);
      function alResponder(evento) {
        // La librería responde desde nuestra propia página (lo dice la guía).
        if (evento.origin !== window.location.origin || !evento.data) return;
        const { parameters3DS, error } = evento.data;
        if (!parameters3DS && !error) return;
        clearTimeout(tope);
        window.removeEventListener('message', alResponder);
        if (parameters3DS) resolver(parameters3DS);
        else rechazar(new Error(`No se pudo verificar la compra con tu banco: ${error}`));
      }
      window.addEventListener('message', alResponder);
      c3ds.reset?.();
      c3ds.publicKey = CULQI_PUBLIC_KEY;
      c3ds.settings = {
        charge: { totalAmount: Math.round(totalConDescuento * 100), returnUrl: window.location.href, currency: 'PEN' },
        card: { email: form.email },
      };
      c3ds.options = { showModal: true, showLoading: true, showIcon: true };
      Promise.resolve(c3ds.initAuthentication(token)).catch((e) => {
        clearTimeout(tope);
        window.removeEventListener('message', alResponder);
        rechazar(new Error(`No se pudo verificar la compra con tu banco: ${e?.message || e}`));
      });
    });
  }

  /**
   * Algunos mensajes de Culqi mandan al cliente a llamar al teléfono de CULQI
   * («Contáctanos al (01) 643 1050») o a «contactarse con el comercio» sin
   * decir cómo. Se cambian por el WhatsApp de la tienda.
   */
  function mensajeParaElCliente(mensaje) {
    const texto = String(mensaje || '').trim();
    const numero = storeConfig.contacto?.telefonoFormato || storeConfig.contacto?.whatsapp || '';
    const escribenos = numero ? ` Si el problema sigue, escríbenos por WhatsApp al ${numero}.` : '';
    if (!texto) return `El pago no pudo procesarse.${escribenos}`;
    if (/643\s*1050/.test(texto)) return `Hubo un problema con el sistema de pagos. Intenta de nuevo en unos minutos.${escribenos}`;
    if (/contáct(e|ese|anos).*comercio|Contáctanos para ayudarte/i.test(texto)) return `${texto}${escribenos}`;
    return texto;
  }

  // La ventana de pago abierta (Culqi Checkout Custom). Se crea una nueva
  // cada vez que el cliente pulsa pagar, con el monto de ese momento.
  const culqiRef = useRef(null);
  useEffect(() => () => culqiRef.current?.close?.(), []);

  /** Lo que Culqi devuelve al terminar: un token para cobrar, o el motivo del rechazo. */
  function alTerminarCulqi() {
    const c = culqiRef.current;
    if (!c) return;
    if (c.token) {
      c.close();
      // Cuotas con tarjeta: Culqi devuelve cuántas eligió el cliente.
      procesarPagoRef.current(c.token.id, { cuotas: cuotasDelToken(c.token) });
    } else if (c.order) {
      // PagoEfectivo, billetera o Cuotéalo: el cliente generó su código o su
      // QR y pagará fuera. El pedido queda «por verificar» hasta que Culqi
      // avise del pago (api/_rutas/culqi-webhook.js).
      c.close();
      registrarOrdenRef.current(c.order.id || c.order);
    } else {
      // Culqi rechazó los datos antes de cobrar y deja el motivo en
      // Culqi.error. Antes se tapaba con un mensaje genérico y nadie sabía
      // qué había pasado: ahora el cliente lee el de Culqi y el panel recibe
      // el detalle técnico (sin datos de la tarjeta).
      const e = c.error || {};
      setStatus('error');
      setErrorMsg((e.user_message || 'No se pudo procesar la tarjeta. Revisa los datos e intenta nuevamente.') + detalleDePrueba('ventana de Culqi', e));
      reportarError(`Culqi no generó el token: ${[e.type, e.code, e.merchant_message || e.user_message].filter(Boolean).join(' · ') || 'sin detalle'}`);
    }
  }

  function handleChange(e) {
    const { name } = e.target;
    let { value } = e.target;
    // El calendario del iPhone ignora el `min` y deja elegir días pasados
    // (25/11/2026): si la fecha no se puede cumplir, se cambia por la más
    // cercana posible y se le avisa al cliente.
    if (name === 'entregaFecha' && value) {
      const minima = primerDiaDeEntrega(new Date(), reglaEntrega);
      if (minima && value < minima) {
        value = minima;
        setAvisoFecha(`Esa fecha ya no se puede cumplir: te pusimos la más cercana, el ${fechaLegible(minima)}.`);
      } else {
        setAvisoFecha('');
      }
    }
    const cambios = { [name]: value };
    // Otro día puede no tener el horario elegido (hoy, por ejemplo, solo desde
    // las 5 p. m.): se borra para que elija uno que exista. Si no, el pedido
    // salía con un horario imposible.
    if (name === 'entregaFecha' && form.entregaHorario &&
      !horariosDeReparto(storeConfig.deliverySlots, value, new Date(), reglaEntrega).some((s) => s.id === form.entregaHorario)) {
      cambios.entregaHorario = '';
    }
    setForm({ ...form, ...cambios });
    if (name === faltante) setFaltante(null);
  }

  // Solo se queja cuando ya hay algo escrito: señalar en rojo un campo vacío
  // que el cliente aún no ha tocado es regañarle por adelantado.
  const errorDoc = form.docNumero
    ? revisarComprobante({ tipo: form.docTipo, numero: form.docNumero, razonSocial: form.razonSocial, identidad: form.docIdentidad })
    : null;

  // Campo que se marcó en rojo al intentar pagar; se apaga en cuanto lo tocan.
  const [faltante, setFaltante] = useState(null);
  const [avisoFecha, setAvisoFecha] = useState('');

  /**
   * ¿Está todo? Si no, lleva al cliente al primer campo que falta, lo marca y
   * dice cuál es. Sin documento válido no se puede emitir el comprobante, y
   * emitirlo es obligatorio al cobrar IGV.
   */
  function isFormValid() {
    const falta = primerCampoQueFalta(form, { fechaMinima: primerDiaDeEntrega(new Date(), reglaEntrega) });
    if (!falta) return true;
    setFaltante(falta.campo);
    setErrorMsg(falta.mensaje);
    const caja = document.querySelector(`[data-campo="${falta.campo}"]`);
    caja?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    // preventScroll: el desplazamiento suave ya lo hace; enfocar sin esto salta de golpe.
    caja?.querySelector('input, select, textarea')?.focus({ preventScroll: true });
    return false;
  }

  async function abrirCulqi() {
    // Mientras se prepara la ventana, otro toque no abre una segunda: con dos
    // ventanas, pagar en la primera daba «No se pudo procesar la tarjeta».
    if (status === 'preparando' || status === 'paying') return;
    if (!isFormValid()) return;
    if (!CULQI_PUBLIC_KEY) {
      setErrorMsg('Falta configurar VITE_CULQI_PUBLIC_KEY en las variables de entorno.');
      return;
    }
    // Culqi Checkout Custom (https://js.culqi.com/checkout-js), según la guía
    // de Culqi consultada el 23/11/2026: el Checkout v4 que usábamos
    // «dejará de estar disponible pronto» y con él el pago fallaba con
    // CCKT-408 (tiempo de espera agotado).
    if (typeof window.CulqiCheckout !== 'function') {
      setErrorMsg('El sistema de pago aún está cargando. Espera un segundo e intenta de nuevo.');
      return;
    }
    setErrorMsg('');
    setStatus('idle');

    culqiRef.current?.close?.();
    // Cuotéalo necesita una ORDEN creada antes de abrir la ventana
    // (docs.culqi.com → Órdenes de pago). Sin orden no hay nada que ofrecer
    // (la tarjeta ya no va por aquí, 18/12/2026): se avisa y el cliente elige
    // otra forma de pago. Por debajo del mínimo ni se intenta.
    if (totalConDescuento < MINIMO_CUOTEALO) {
      setErrorMsg(`Cuotéalo BCP pide un mínimo de S/ ${MINIMO_CUOTEALO}. Elige otra forma de pago.`);
      return;
    }
    setStatus('preparando');
    const orderId = await crearOrdenDeCulqi();
    setStatus('idle');
    if (!orderId) {
      setErrorMsg('No pudimos preparar Cuotéalo BCP en este momento. Inténtalo otra vez o elige otra forma de pago.');
      return;
    }
    const medios = mediosDeCulqi(totalConDescuento, Boolean(orderId));
    const culqi = new window.CulqiCheckout(CULQI_PUBLIC_KEY, {
      settings: {
        title: NOMBRE_TIENDA,
        currency: 'PEN',
        amount: Math.round(totalConDescuento * 100), // Culqi trabaja en céntimos
        ...(orderId && { order: orderId }),
      },
      // Paso 2 de la guía de Culqi («Envía nombre, apellido e email de tu
      // cliente»): ya los escribió en nuestro formulario, no se le vuelven a pedir.
      client: clienteParaCulqi(form),
      options: {
        lang: 'es',
        modal: true,
        // Solo Cuotéalo (ver mediosDeCulqi, decisión del 18/12/2026).
        paymentMethods: medios,
        paymentMethodsSort: Object.keys(medios),
      },
      appearance: { menuType: 'sidebar' },
    });
    culqi.culqi = alTerminarCulqi;
    culqiRef.current = culqi;
    culqi.open();
  }

  /** Crea la orden de Culqi para los pagos que se hacen después (PagoEfectivo, billeteras, Cuotéalo). Devuelve su id o null. */
  async function crearOrdenDeCulqi() {
    try {
      const res = await fetch('/api/culqi-orden?accion=crear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(datosDelPago()),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.orderId) {
        reportarError(`No se creó la orden de Culqi: ${res.status} ${data?.error || ''}`);
        return null;
      }
      return data.orderId;
    } catch (err) {
      reportarError(err);
      return null;
    }
  }

  /** El cliente generó su código (CIP) o su QR: se guarda el pedido y va a «gracias» con las instrucciones. */
  async function registrarOrden(orderId) {
    setStatus('paying');
    try {
      const res = await fetch('/api/culqi-orden?accion=registrar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(mensajeParaElCliente(data?.error) + detalleDePrueba(`orden, ${res.status}`, data));
      const slot = storeConfig.deliverySlots.find((s) => s.id === form.entregaHorario);
      // Copia para «Cambiar forma de pago» en /gracias (src/lib/cambiarPago.js).
      guardarParaCambiar({ items, form, ubicacion, orderId, code: data.orderCode, promo: promo?.code || '' });
      clearCart();
      navigate('/gracias', {
        state: {
          culqiOrderId: orderId,
          orderCode: data.orderCode,
          monto: data.monto ?? totalConDescuento,
          entregaFecha: form.entregaFecha,
          entregaHorario: slot ? slot.label : '',
          porVerificar: data.estado !== 'Pagado',
          metodo: 'Cuotéalo BCP (Culqi)',
          cip: data.cip,
          venceCip: data.vence,
          cuotealo: data.cuotealo,
          pagoCulqi: true,
        },
      });
    } catch (err) {
      setStatus('error');
      setErrorMsg(err.message);
    }
  }
  const registrarOrdenRef = useRef(registrarOrden);
  useEffect(() => { registrarOrdenRef.current = registrarOrden; });

  /** Lo que se manda al servidor para cobrar: lo mismo para la tarjeta y para las órdenes de Culqi. */
  function datosDelPago() {
    const slot = storeConfig.deliverySlots.find((s) => s.id === form.entregaHorario);
    return {
      email: form.email,
      nombre: form.nombre,
      telefono: form.telefono,
      zona: 'Lima Metropolitana',
      direccion: `${form.direccion}, ${form.distrito}${form.referencia ? ` (Ref: ${form.referencia})` : ''}`,
      ubicacion: ubicacion ? `https://www.google.com/maps?q=${ubicacion.lat},${ubicacion.lng}` : '',
      entrega: `${form.entregaFecha} · ${slot ? slot.label : form.entregaHorario}`,
      items,
      promoCode: promo?.code,
      // Si llegó por el enlace de un profesional aliado, se anota en el
      // pedido. El servidor comprueba que ese aliado exista.
      referido: referidoActual() || undefined,
      observaciones: form.observaciones.trim() || undefined,
      // El servidor recalcula el total por su cuenta; esto solo le sirve
      // para comprobar que coincide con lo que se mostró en pantalla y
      // negarse a cobrar de más si no cuadra.
      docTipo: form.docTipo,
      docIdentidad: form.docIdentidad,
      docNumero: form.docNumero,
      razonSocial: form.razonSocial,
      montoMostrado: totalConDescuento,
    };
  }

  /**
   * Cobra con el token de Culqi. Sigue la guía de Culqi 3DS (docs.culqi.com,
   * 23/11/2026): manda la huella del dispositivo y, si el banco pide verificar
   * al titular, abre la ventana de verificación y vuelve a cobrar con su resultado.
   */
  async function procesarPago(token, previo = {}) {
    setStatus('paying');
    try {
      const deviceId = previo.deviceId ?? (await huellaDelDispositivo());
      const slot = storeConfig.deliverySlots.find((s) => s.id === form.entregaHorario);
      const res = await fetch('/api/create-charge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          deviceId: deviceId || undefined,
          autenticacion3DS: previo.autenticacion3DS,
          cuotas: previo.cuotas || undefined,
          ...datosDelPago(),
        }),
      });
      const data = await res.json();
      if (res.ok && data?.necesita3DS) {
        const autenticacion3DS = await verificarConElBanco(token);
        return procesarPago(token, { ...previo, deviceId, autenticacion3DS });
      }
      if (!res.ok) {
        throw new Error(mensajeParaElCliente(data?.error || data?.user_message || data?.merchant_message) + detalleDePrueba(`cobro, ${res.status}`, data));
      }
      clearCart();
      // Lo que cobró el servidor, que puede ser MENOS que lo mostrado.
      const cobrado = Number.isFinite(data.amount) ? data.amount / 100 : totalConDescuento;
      trackPurchase(data.orderCode || data.id, cobrado);
      navigate('/gracias', {
        state: {
          chargeId: data.id,
          orderCode: data.orderCode,
          monto: cobrado,
          entregaFecha: form.entregaFecha,
          entregaHorario: slot ? slot.label : '',
          // El cobro salió bien pero el pedido no se pudo guardar: hay que
          // decírselo al cliente en vez de darle un código que no funciona.
          aviso: data.guardado === false ? data.aviso : null,
        },
      });
    } catch (err) {
      setStatus('error');
      setErrorMsg(err.message);
    }
  }

  // Registra un pedido con pago manual (Yape/Plin directo o transferencia):
  // queda como "Pago por verificar" y se abre WhatsApp para enviar el comprobante.
  async function registrarPedidoManual(metodoLabel) {
    if (!isFormValid()) return;
    setErrorMsg('');
    setStatus('paying');
    const slot = storeConfig.deliverySlots.find((s) => s.id === form.entregaHorario);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          metodo: metodoLabel,
          monto: totalConDescuento,
          nombre: form.nombre,
          email: form.email,
          telefono: form.telefono,
          zona: 'Lima Metropolitana',
          direccion: `${form.direccion}, ${form.distrito}${form.referencia ? ` (Ref: ${form.referencia})` : ''}`,
          ubicacion: ubicacion ? `https://www.google.com/maps?q=${ubicacion.lat},${ubicacion.lng}` : '',
          entrega: `${form.entregaFecha} · ${slot ? slot.label : form.entregaHorario}`,
          items,
          promoCode: promo?.code,
          // Si llegó por el enlace de un profesional aliado, se anota en el
          // pedido. El servidor comprueba que ese aliado exista.
          referido: referidoActual() || undefined,
          observaciones: form.observaciones.trim() || undefined,
          docTipo: form.docTipo,
          docIdentidad: form.docIdentidad,
          docNumero: form.docNumero,
          razonSocial: form.razonSocial,
          montoMostrado: totalConDescuento,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.code) throw new Error(data?.error || 'No se pudo registrar el pedido.');
      const montoFinal = data.monto ?? totalConDescuento;

      if (storeConfig.whatsapp) {
        const msg = encodeURIComponent(
          metodoLabel === METODO_LINK_DE_PAGO
            ? mensajePedidoConLink({ nombre: form.nombre, codigo: data.code, monto: montoFinal })
            : metodoLabel === 'Contra entrega'
            ? adelanto > 0
              ? `Hola, soy ${form.nombre}. Acabo de hacer mi pedido *${data.code}* por ${currencyFormatter.format(montoFinal)} y ya envié el adelanto de ${currencyFormatter.format(adelanto)}. Aquí va mi comprobante; el saldo de ${currencyFormatter.format(saldo)} lo pago al recibirlo.`
              : `Hola, soy ${form.nombre}. Acabo de hacer mi pedido *${data.code}* por ${currencyFormatter.format(montoFinal)}, para pagar al recibirlo. Quedo atento a la coordinación de la entrega.`
            : `Hola, soy ${form.nombre}. Acabo de pagar por ${metodoLabel} mi pedido *${data.code}* por ${currencyFormatter.format(montoFinal)}. Aquí envío mi comprobante:`
        ) + (form.observaciones.trim() ? encodeURIComponent(`\n\nObservaciones: ${form.observaciones.trim()}`) : '');
        window.open(`https://wa.me/${storeConfig.whatsapp}?text=${msg}`, '_blank');
      }
      clearCart();
      trackPurchase(data.code, montoFinal);
      navigate('/gracias', {
        state: {
          orderCode: data.code,
          metodo: metodoLabel,
          porVerificar: true,
          monto: montoFinal,
          entregaFecha: form.entregaFecha,
          entregaHorario: slot ? slot.label : '',
        },
      });
    } catch (err) {
      setStatus('error');
      setErrorMsg(err.message + ' También puedes escribirnos por WhatsApp para confirmar tu pedido.');
    }
  }

  // Mensaje de WhatsApp para cotizar envío a provincia, con el resumen del pedido.
  function mensajeCotizacion() {
    const lineas = items.map((i) => {
      const size = getSizeById(i.sizeId);
      const color = getColorById(i.colorId);
      const ops = (i.opcionesDetalle || []).map((d) => `${d.grupoLabel}: ${d.valorLabel}`).join(', ');
      const detalle = esLineaDeServicio(i)
        ? 'servicio'
        : `${size?.label || i.sizeId}, ${color?.label || i.colorId}${ops ? `, ${ops}` : ''}`;
      return `• ${i.productName} x${i.qty} (${detalle}) — ${currencyFormatter.format(i.unitPrice * i.qty)}`;
    });
    const destino = [form.distrito, form.provincia, form.departamento].filter(Boolean).join(', ');
    return encodeURIComponent(
      `Hola, quiero cotizar el envío de este pedido a provincia:\n\n${lineas.join('\n')}\n\nTotal productos: ${currencyFormatter.format(totalAmount)} (envío por cotizar)\nDestino: ${destino || '(por indicar)'}\nMi nombre: ${form.nombre || '(por indicar)'}`
    );
  }

  const zonaBtn = (id, label) => (
    <button
      type="button"
      onClick={() => setZona(id)}
      className={`flex-1 rounded-lg border px-4 py-3 text-sm font-medium transition ${
        zona === id ? 'border-ink bg-ink text-white' : 'border-neutral-300 hover:border-neutral-500'
      }`}
    >
      {label}
    </button>
  );

  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      {/* Para volver sin el botón del navegador (pedido del dueño, 27/11/2026). */}
      <Link to="/carrito" className="text-sm text-neutral-500 hover:text-ink">
        ← Volver al carrito
      </Link>
      <h1 className="mb-4 mt-3 text-2xl font-semibold tracking-tight">
        {soloServicios ? 'Datos del servicio y pago' : 'Datos de envío y pago'}
      </h1>

      {/* La fila de confianza habla de la entrega del mueble ("Entrega a tu
          casa"): en la compra de un servicio no aplica, así que no se pinta. */}
      {!soloServicios && confianza.length > 0 && (
        <div className="mb-6 grid grid-cols-1 gap-2 rounded-lg bg-neutral-50 p-3 text-xs text-neutral-600 sm:grid-cols-3">
          {confianza.map((c, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="text-base">{c.icono}</span>
              <span>{c.texto}</span>
            </div>
          ))}
        </div>
      )}

      <ResumenDelPedido items={items} totalProductos={totalAmount} />

      <p className="mb-2 text-sm font-medium text-neutral-700">
        {soloServicios ? '¿Dónde será el servicio?' : '¿Dónde entregamos?'}
      </p>
      <div className="mb-6 flex gap-3">
        {zonaBtn('lima', 'Lima Metropolitana')}
        {zonaBtn('provincia', 'Provincia')}
      </div>

      {zona === 'provincia' ? (
        <ProvinciaFlow
          form={form}
          handleChange={handleChange}
          mensajeCotizacion={mensajeCotizacion}
          totalAmount={totalAmount}
          nacionalOptions={nacionalOptions}
          onSelectUbicacion={setNacionalUbicacion}
          ubigeoLoading={!ubigeo}
          storeConfig={storeConfig}
          currencyFormatter={currencyFormatter}
        />
      ) : (
        <>
          <form className="grid grid-cols-1 gap-4 sm:grid-cols-2" onSubmit={(e) => e.preventDefault()}>
            <Field label="Nombre completo" name="nombre" value={form.nombre} onChange={handleChange} full marcado={faltante} />
            <Field label="Correo electrónico" name="email" type="email" value={form.email} onChange={handleChange} marcado={faltante} />
            <Field label="Teléfono / WhatsApp" name="telefono" value={form.telefono} onChange={handleChange} marcado={faltante} />
            <Field label="Dirección" name="direccion" value={form.direccion} onChange={handleChange} full marcado={faltante} />
            <div data-campo="distrito" className={faltante === 'distrito' ? 'rounded-lg ring-2 ring-red-500 ring-offset-2' : ''}>
              <LocationSearch
                label="Distrito"
                options={limaOptions}
                value={form.distrito}
                onSelect={(op) => {
                  setLimaDistrito(op);
                  if (faltante === 'distrito') setFaltante(null);
                }}
                placeholder="Busca tu distrito..."
                disabled={!ubigeo}
              />
            </div>
            <Field
              label="Referencia (opcional)"
              name="referencia"
              value={form.referencia}
              onChange={handleChange}
              required={false}
              placeholder="Ej. portón negro, frente al parque"
            />

            {/* Datos para el comprobante.

                Cada campo extra en un checkout hace que alguien abandone, así
                que esto se queda en UN campo para casi todo el mundo: el DNI.
                La factura la pide una minoría (quien compra a nombre de su
                empresa) y va detrás de una casilla, no estorbando a los demás. */}
            <div className="sm:col-span-2 rounded-lg border border-neutral-200 bg-white p-4">
              <p className="text-sm font-medium">Datos para tu comprobante</p>
              <p className="mt-1 text-xs text-neutral-500">
                Lo necesitamos para emitirte la boleta o la factura de tu compra.
              </p>

              <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {form.docTipo === 'boleta' ? (
                  <>
                    {/* Quien no tiene DNI (extranjeros) también recibe su boleta:
                        SUNAT acepta el carné de extranjería y el pasaporte. */}
                    <label className="text-sm">
                      <span className="mb-1 block text-neutral-700">Documento</span>
                      <select
                        name="docIdentidad"
                        value={form.docIdentidad}
                        onChange={(e) => setForm((prev) => ({ ...prev, docIdentidad: e.target.value, docNumero: '' }))}
                        className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 outline-none focus:border-ink"
                      >
                        {Object.entries(DOCUMENTOS_BOLETA).map(([valor, nombre]) => (
                          <option key={valor} value={valor}>{nombre}</option>
                        ))}
                      </select>
                    </label>
                    <Field
                      label={form.docIdentidad === 'DNI' ? 'DNI' : 'Número del documento'}
                      name="docNumero"
                      value={form.docNumero}
                      onChange={handleChange}
                      placeholder={form.docIdentidad === 'DNI' ? '8 dígitos' : 'Letras y números'}
                      marcado={faltante}
                    />
                  </>
                ) : (
                  <>
                    <Field
                      label="RUC"
                      name="docNumero"
                      value={form.docNumero}
                      onChange={handleChange}
                      placeholder="11 dígitos"
                      marcado={faltante}
                    />
                    <Field
                      label="Razón social"
                      name="razonSocial"
                      value={form.razonSocial}
                      onChange={handleChange}
                      placeholder="Como figura en la SUNAT"
                      marcado={faltante}
                    />
                  </>
                )}
              </div>

              <label className="mt-3 flex items-center gap-2 text-sm text-neutral-700">
                <input
                  type="checkbox"
                  checked={form.docTipo === 'factura'}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      docTipo: e.target.checked ? 'factura' : 'boleta',
                      docIdentidad: 'DNI',
                      // El número cambia de significado (DNI vs RUC), así que
                      // se limpia: dejar ocho dígitos en un campo de RUC solo
                      // sirve para que el cliente no entienda por qué falla.
                      docNumero: '',
                      razonSocial: '',
                    }))
                  }
                  className="h-4 w-4 rounded border-neutral-300"
                />
                Necesito factura (compra a nombre de una empresa)
              </label>

              {/* Quien compra para una empresa suele querer cantidad o una
                  cotización formal: se le ofrece el canal de ventas corporativas. */}
              {form.docTipo === 'factura' && correoCorporativo(storeConfig) && (
                <p className="mt-2 text-xs text-neutral-500">
                  🏢 ¿Compras para tu empresa o en cantidad? Escríbenos a{' '}
                  <a href={enlaceCorreoCorporativo(correoCorporativo(storeConfig))} className="break-all font-medium text-neutral-800 underline">
                    {correoCorporativo(storeConfig)}
                  </a>{' '}
                  y te preparamos una cotización corporativa.
                </p>
              )}

              {errorDoc && <p className="mt-2 text-xs text-red-600">{errorDoc}</p>}
            </div>

            <div className="sm:col-span-2">
              <MapPicker onChange={setUbicacion} onGeoDistrict={handleGeoDistrito} />
              <p className="mt-2 text-xs text-neutral-500">
                💡 Si estás en el lugar {soloServicios ? 'del servicio' : 'de entrega'}, usa «Usar mi ubicación actual» y el pin se colocará solo.
              </p>
            </div>

            <div className="sm:col-span-2 mt-2 rounded-lg border border-neutral-200 bg-white p-4">
              <p className="text-sm font-medium">{soloServicios ? 'Primera visita' : 'Entrega'}</p>
              {soloServicios ? (
                <p className="mt-1 text-xs text-neutral-500">
                  Elige desde cuándo podemos ir y en qué horario te encontramos. La fecha exacta te la
                  confirmamos por WhatsApp.
                </p>
              ) : (
                <p className="mt-1 text-xs text-neutral-500">
                  {textoDePlazo(reglaEntrega)} Elige desde cuándo podemos entregarte y en qué horario estarás en casa.
                  {hayServicio && ' El servicio que contrataste lo coordinamos contigo por WhatsApp.'}
                </p>
              )}
              <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {/* El día de la semana justo debajo de la fecha (dueño,
                    06/12/2026): el calendario solo enseña números. */}
                <div>
                  <Field
                    label={soloServicios ? 'Fecha preferida' : 'Fecha de entrega preferida'}
                    name="entregaFecha"
                    type="date"
                    value={form.entregaFecha}
                    onChange={handleChange}
                    min={primerDiaDeEntrega(new Date(), reglaEntrega)}
                    marcado={faltante}
                  />
                  {form.entregaFecha && (
                    <p className="mt-1 text-sm font-medium text-neutral-700">
                      📅 {fechaLegible(form.entregaFecha).replace(/^./, (c) => c.toUpperCase())}
                    </p>
                  )}
                </div>
                <label className="text-sm" data-campo="entregaHorario">
                  <span className="mb-1 block text-neutral-700">Rango de horario</span>
                  <select
                    name="entregaHorario"
                    value={form.entregaHorario}
                    onChange={handleChange}
                    required
                    className={`w-full rounded-lg border bg-white px-3 py-2 outline-none focus:border-ink ${
                      faltante === 'entregaHorario' ? 'border-red-500 ring-2 ring-red-200' : 'border-neutral-300'
                    }`}
                  >
                    <option value="">Selecciona un horario</option>
                    {horariosDeReparto(storeConfig.deliverySlots, form.entregaFecha, new Date(), reglaEntrega).map((s) => (
                      <option key={s.id} value={s.id}>{s.label}</option>
                    ))}
                  </select>
                </label>
              </div>
              {avisoFecha && <p className="mt-2 text-xs text-amber-700">{avisoFecha}</p>}
              {/* Una tarima para hoy depende de que el taller tenga hueco: se
                  dice ANTES de pagar, no después. */}
              {!soloServicios && !reglaEntrega.seguro && form.entregaFecha === diaLima() && (
                <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  ⏱️ Para hoy depende de la disponibilidad del taller: te lo confirmamos por WhatsApp. Si no
                  alcanza, coordinamos contigo otra fecha.
                </p>
              )}
            </div>

            {/* Peticiones del cliente («llamar antes de llegar», «dejarlo con el
                portero»…): viajan con el pedido y el dueño las ve en el panel. */}
            <label className="sm:col-span-2 block text-sm">
              <span className="mb-1 block text-neutral-700">
                Observaciones o pedidos especiales <span className="text-neutral-400">(opcional)</span>
              </span>
              <textarea
                name="observaciones"
                value={form.observaciones}
                onChange={handleChange}
                rows={3}
                maxLength={MAX_OBSERVACIONES}
                placeholder="Ej.: llamar antes de llegar, dejarlo con el portero, una duda sobre el color…"
                className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 outline-none focus:border-ink"
              />
              <span className="mt-1 block text-xs text-neutral-500">
                Si pides algún cambio en el producto que cambie el precio, te escribimos por WhatsApp antes de fabricarlo.
              </span>
            </label>
          </form>

          {/* ===== Código de descuento =====
              Se puede ocultar desde el panel (Editar página → Pagos): mientras
              no haya cupones en circulación, el campo solo invita a buscar uno
              en Google y a abandonar el carrito. */}
          {mostrarCupon && (
          <div className="mt-6">
            <p className="mb-2 text-sm font-medium text-neutral-700">¿Tienes un código de descuento?</p>
            {promo ? (
              <div className="flex items-center justify-between rounded-lg border border-green-200 bg-green-50 px-4 py-2.5 text-sm">
                <span className="text-green-800">
                  ✓ Código <span className="font-mono font-semibold">{promo.code}</span> aplicado
                </span>
                <button type="button" onClick={quitarPromo} className="text-xs text-green-800 underline">
                  Quitar
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <input
                  value={promoInput}
                  onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                  onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), aplicarPromo())}
                  placeholder="Código de descuento"
                  className="flex-1 rounded-lg border border-neutral-300 px-3 py-2 text-sm uppercase outline-none focus:border-ink"
                />
                <button
                  type="button"
                  onClick={aplicarPromo}
                  disabled={promoLoading || !promoInput.trim()}
                  className="rounded-lg border border-ink px-4 py-2 text-sm font-medium transition hover:bg-neutral-100 disabled:opacity-50"
                >
                  {promoLoading ? 'Verificando...' : 'Aplicar'}
                </button>
              </div>
            )}
            {promoMsg && !promo && <p className="mt-1.5 text-xs text-red-600">{promoMsg}</p>}
          </div>
          )}

          {/* El resumen muestra SIEMPRE el mismo número que se va a cobrar.
              Antes, si el descuento venía de una oferta automática (sin cupón),
              aquí salía el precio sin rebajar mientras el botón cobraba el
              rebajado: el cliente veía S/ 850 y se le pedía yapear otra cosa. */}
          <div className="mt-4 space-y-1.5 rounded-lg border border-neutral-200 px-4 py-3">
            {descuentoTotal > 0 ? (
              <>
                <div className="flex items-center justify-between text-sm text-neutral-500">
                  <span>Subtotal</span>
                  <span>{currencyFormatter.format(totalAmount)}</span>
                </div>
                <div className="flex items-center justify-between text-sm text-green-700">
                  <span>
                    {promo && promo.descuento >= descuentoTotal
                      ? `Descuento (${promo.code})`
                      : descuentosAuto.find((d) => d.descuento === descuentoTotal)?.razon || 'Descuento'}
                  </span>
                  <span>-{currencyFormatter.format(descuentoTotal)}</span>
                </div>
                <div className="flex items-center justify-between border-t border-neutral-100 pt-1.5">
                  <span className="text-sm text-neutral-500">Total a pagar</span>
                  <span className="text-lg font-semibold">{currencyFormatter.format(totalConDescuento)}</span>
                </div>
              </>
            ) : (
              <div className="flex items-center justify-between">
                <span className="text-sm text-neutral-500">Total a pagar</span>
                <span className="text-lg font-semibold">{currencyFormatter.format(totalAmount)}</span>
              </div>
            )}
          </div>

          {/* ===== Método de pago ===== */}
          <p className="mb-2 mt-6 text-sm font-medium text-neutral-700">¿Cómo quieres pagar?</p>
          {metodosDisponibles.length > 0 ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {metodosDisponibles.map((m) => (
                <MetodoBtn
                  key={m.key}
                  active={metodoPago === m.key}
                  onClick={() => setMetodoPago(m.key)}
                  title={m.title}
                  subtitle={m.subtitle}
                />
              ))}
            </div>
          ) : (
            <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
              Por ahora no hay un método de pago disponible en la web. Escríbenos por WhatsApp
              para completar tu compra.
            </p>
          )}
          {/* Que el cliente sepa por qué no ve el contra entrega, si otro producto sí lo tiene. */}
          {productosSinContraEntrega.length > 0 && productosSinContraEntrega.length < items.length && (
            <p className="mt-2 text-xs text-neutral-500">
              El pago contra entrega no está disponible para:{' '}
              {productosSinContraEntrega.map((p) => p.name).filter(Boolean).join(', ')}.
            </p>
          )}

          {metodoPago === 'linkPago' && (
            <div className="mt-4 rounded-lg border border-sky-200 bg-sky-50 p-4 text-sm text-sky-950">
              <p className="font-medium">Así funciona</p>
              <ol className="mt-2 list-decimal space-y-1 pl-5">
                <li>Registra tu pedido con el botón de abajo. Se abrirá WhatsApp con tu pedido escrito: envíanos ese mensaje.</li>
                <li>Te mandamos el link de pago por {currencyFormatter.format(totalConDescuento)}.</li>
                <li>Pagas desde el celular con {CON_LINK_DE_PAGO.slice(0, -1).join(', ')} o la billetera de tu banco, y confirmamos tu pedido.</li>
              </ol>
              <p className="mt-2 text-xs text-sky-800">Respondemos en nuestro horario de atención. Tu pedido queda guardado mientras tanto.</p>
            </div>
          )}

          {metodoPago === 'contraEntrega' && (
            <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
              {adelanto > 0 ? (
                <>
                  {/* El mueble se fabrica a medida: el adelanto cubre el
                      material antes de empezar a cortar. */}
                  <p className="font-medium">Pagas en dos partes</p>
                  <dl className="mt-2 space-y-1">
                    <div className="flex justify-between gap-4">
                      <dt>Adelanto ahora, por {cuentaAdelanto?.nombre || 'Yape'}</dt>
                      <dd className="font-semibold tabular-nums">{currencyFormatter.format(adelanto)}</dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt>Al recibir, en efectivo</dt>
                      <dd className="font-semibold tabular-nums">{currencyFormatter.format(saldo)}</dd>
                    </div>
                  </dl>
                  {cuentaAdelanto?.numero && (
                    <p className="mt-3 border-t border-emerald-200 pt-3">
                      Envía el adelanto a <strong>{cuentaAdelanto.numero}</strong>
                      {cuentaAdelanto.titular && <> — {cuentaAdelanto.titular}</>}
                    </p>
                  )}
                  {cuentaAdelanto?.qr && (
                    <img
                      src={cuentaAdelanto.qr}
                      alt={`Código QR de ${cuentaAdelanto.nombre}`}
                      className="mt-2 h-40 w-40 rounded-lg border border-emerald-200 bg-white object-contain p-1"
                    />
                  )}
                  <p className="mt-2 text-xs text-emerald-800">
                    {soloServicios
                      ? 'Confirmamos tu servicio en cuanto verifiquemos el adelanto. El resto lo pagas el día que lo recibes.'
                      : 'Tu pedido entra a fabricación en cuanto confirmemos el adelanto. El resto lo pagas al recibirlo — ten el monto listo, el repartidor puede no llevar cambio.'}
                  </p>
                </>
              ) : (
                <>
                  <p className="font-medium">Pagas cuando lo recibes</p>
                  <p className="mt-1 text-emerald-900">
                    No pagas nada ahora. Al entregarte el pedido abonas{' '}
                    <strong>{currencyFormatter.format(totalConDescuento)}</strong> en efectivo.
                  </p>
                  <p className="mt-2 text-xs text-emerald-800">
                    Ten el monto listo: el repartidor puede no llevar cambio.
                  </p>
                </>
              )}
            </div>
          )}

          {cuentaDirecta && (
            <div className="mt-4 rounded-lg border border-purple-200 bg-purple-50 p-4 text-sm text-purple-950">
              <p className="font-medium">Paga con {cuentaDirecta.nombre}:</p>
              {cuentaDirecta.qr && (
                <img
                  src={cuentaDirecta.qr}
                  alt={`Código QR de ${cuentaDirecta.nombre}`}
                  className="mt-2 h-44 w-44 rounded-lg border border-purple-200 bg-white object-contain p-1"
                />
              )}
              <p className="mt-2 text-2xl font-bold tracking-wide">{cuentaDirecta.numero}</p>
              <p className="text-xs text-purple-800">{cuentaDirecta.titular}</p>
              <ol className="mt-3 list-decimal space-y-1 pl-5 text-xs">
                <li>
                  Abre tu app de {cuentaDirecta.nombre}, {cuentaDirecta.qr ? 'escanea el QR o ' : ''}envía{' '}
                  {currencyFormatter.format(totalConDescuento)} a ese número.
                </li>
                <li>Guarda la captura de tu pago.</li>
                <li>Toca el botón de abajo: registramos tu pedido y se abre WhatsApp para que nos envíes tu comprobante.</li>
              </ol>
              <p className="mt-2 text-xs text-purple-800">
                Tu pedido queda «por verificar» y lo confirmamos apenas revisemos el pago.
              </p>
            </div>
          )}

          {metodoPago === 'transferencia' && (
            <div className="mt-4 rounded-lg border border-sky-200 bg-sky-50 p-4 text-sm text-sky-950">
              <p className="font-medium">Transferencia bancaria</p>
              {storeConfig.banks.length > 0 ? (
                <div className="mt-2 space-y-3">
                  {storeConfig.banks.map((b) => (
                    <div key={b.cci || b.cuenta} className="rounded-md bg-white/70 p-3 text-xs">
                      <p className="font-semibold">{b.banco} — {b.titular}</p>
                      <p className="mt-1">Cuenta: <span className="font-mono">{b.cuenta}</span></p>
                      <p>CCI: <span className="font-mono">{b.cci}</span></p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs">
                  Escríbenos por WhatsApp y te enviamos los datos de la cuenta al instante.
                </p>
              )}
              <p className="mt-3 text-xs text-sky-800">
                Después de transferir {currencyFormatter.format(totalConDescuento)}, toca el botón de abajo:
                registramos tu pedido y nos envías tu constancia por WhatsApp.
              </p>
            </div>
          )}

          {errorMsg && (
            <p className="mt-4 rounded-lg bg-red-50 px-4 py-2 text-sm text-red-700">{errorMsg}</p>
          )}

          {metodosDisponibles.length > 0 && metodoPago === 'culqi' ? (
            <>
              {CULQI_DE_PRUEBA && (
                <p className="mt-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900">
                  🧪 Versión de PRUEBA de Culqi: no se cobra nada de verdad.
                </p>
              )}
              <button
                onClick={abrirCulqi}
                disabled={status === 'paying' || status === 'preparando'}
                className="mt-6 w-full rounded-lg bg-ink px-6 py-3 text-sm font-medium text-white transition hover:bg-neutral-800 disabled:opacity-60"
              >
                {status === 'paying'
                  ? 'Procesando pago...'
                  : 'Continuar con Cuotéalo BCP'}
              </button>
              <p className="mt-3 text-center text-xs text-neutral-400">
                Pago seguro procesado por Culqi. El BCP te dice al instante si te aprueba las cuotas.
              </p>
            </>
          ) : metodosDisponibles.length > 0 ? (
            <button
              onClick={() => registrarPedidoManual(METODO_PEDIDO[metodoPago])}
              disabled={status === 'paying' || status === 'preparando'}
              className="mt-6 w-full rounded-lg bg-ink px-6 py-3 text-sm font-medium text-white transition hover:bg-neutral-800 disabled:opacity-60"
            >
              {status === 'paying'
                ? 'Registrando pedido...'
                : metodoPago === 'linkPago'
                  ? 'Registrar pedido y pedir mi link de pago'
                  : metodoPago === 'contraEntrega'
                  ? adelanto > 0
                    ? 'Ya pagué el adelanto — registrar pedido'
                    : 'Confirmar pedido — pago al recibir'
                  : 'Ya pagué — registrar pedido y enviar comprobante'}
            </button>
          ) : null}
          <AvisoLegalDelPago />
        </>
      )}
    </main>
  );
}

// Antes de pagar el cliente tiene que poder leer las condiciones y saber qué
// se hace con sus datos (Código del Consumidor, art. 47.a; reglamento de la
// Ley 29733, DS 016-2024-JUS, art. 6). Faltaba en el pago (revisión legal del
// 26/11/2026). Es un aviso, no una casilla: los datos del pedido se tratan por
// el contrato (Ley 29733, art. 14.5) y no necesitan un consentimiento aparte.
function AvisoLegalDelPago() {
  return (
    <p className="mt-4 text-center text-xs text-neutral-500">
      Al confirmar tu pedido aceptas los{' '}
      <Link to="/terminos-condiciones" target="_blank" className="underline">Términos y condiciones</Link> y la{' '}
      <Link to="/cambios-y-devoluciones" target="_blank" className="underline">política de cambios y devoluciones</Link>.
      Tus datos se usan para atender tu pedido según nuestra{' '}
      <Link to="/politica-privacidad" target="_blank" className="underline">Política de privacidad</Link>.
    </p>
  );
}

function MetodoBtn({ active, onClick, title, subtitle }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-lg border px-4 py-3 text-left transition ${
        active ? 'border-ink bg-ink text-white' : 'border-neutral-300 hover:border-neutral-500'
      }`}
    >
      <span className="block text-sm font-medium">{title}</span>
      <span className={`block text-xs ${active ? 'text-white/70' : 'text-neutral-500'}`}>{subtitle}</span>
    </button>
  );
}

// Flujo para provincia: el envío corre por cuenta del cliente y se cotiza antes de pagar.
function ProvinciaFlow({
  form,
  handleChange,
  mensajeCotizacion,
  totalAmount,
  nacionalOptions,
  onSelectUbicacion,
  ubigeoLoading,
  storeConfig,
  currencyFormatter,
}) {
  const ubicacionLabel = [form.distrito, form.provincia, form.departamento].filter(Boolean).join(', ');
  return (
    <div>
      {/* Quién paga qué, dicho exacto.
          El texto anterior prometía "te respondemos con el costo total": eso es
          una promesa que la tienda NO puede cumplir, porque el flete lo cobra y
          lo fija la agencia de transporte, no nosotros. Prometer un precio que
          no se controla es justo lo que termina en un reclamo. Se cambia por lo
          que de verdad se cubre, y se dan el peso y la medida del bulto para
          que el cliente pueda cotizar solo. */}
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <p className="font-medium">Envío a provincia</p>
        <p className="mt-1">
          Preparamos y embalamos tu pedido y lo llevamos <strong>sin costo</strong> hasta la agencia
          de transporte que elijas en Lima.
        </p>
        <p className="mt-1">
          El flete desde esa agencia hasta tu ciudad <strong>lo pagas tú al recogerlo</strong>,
          directamente a la agencia: ese precio lo fija ella, no nosotros.
        </p>
        {storeConfig.pesoEnvio && (
          <p className="mt-1">
            Para cotizar con la agencia: {storeConfig.pesoEnvio}
          </p>
        )}
      </div>

      <form className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2" onSubmit={(e) => e.preventDefault()}>
        <Field label="Nombre completo" name="nombre" value={form.nombre} onChange={handleChange} full />
        <div className="sm:col-span-2">
          <LocationSearch
            label="Distrito"
            options={nacionalOptions}
            value={ubicacionLabel}
            onSelect={onSelectUbicacion}
            placeholder="Busca tu distrito (ej. Wanchaq)..."
            disabled={ubigeoLoading}
          />
          {ubicacionLabel && (
            <p className="mt-1.5 text-xs text-neutral-500">Destino: {ubicacionLabel}</p>
          )}
        </div>
      </form>

      <div className="mt-6 flex items-center justify-between rounded-lg border border-neutral-200 px-4 py-3">
        <span className="text-sm text-neutral-500">Total productos (sin envío)</span>
        <span className="text-lg font-semibold">{currencyFormatter.format(totalAmount)}</span>
      </div>

      {storeConfig.whatsapp ? (
        <a
          href={`https://wa.me/${storeConfig.whatsapp}?text=${mensajeCotizacion()}`}
          target="_blank"
          rel="noreferrer"
          className="mt-6 block w-full rounded-lg bg-[#25D366] px-6 py-3 text-center text-sm font-medium text-white transition hover:opacity-90"
        >
          Coordinar mi envío por WhatsApp
        </a>
      ) : (
        <p className="mt-6 rounded-lg bg-neutral-100 px-4 py-3 text-center text-sm text-neutral-600">
          Escríbenos para cotizar tu envío a provincia y completar la compra.
        </p>
      )}
      <p className="mt-3 text-center text-xs text-neutral-400">
        Escríbenos a qué agencia lo llevamos y coordinamos la entrega. Tu carrito queda guardado.
      </p>
    </div>
  );
}

function Field({ label, name, value, onChange, type = 'text', full = false, required = true, placeholder, min, marcado }) {
  // marcado = el campo que falta al intentar pagar: ese se pinta en rojo.
  const falta = marcado && marcado === name;
  return (
    <label className={`text-sm ${full ? 'sm:col-span-2' : ''}`} data-campo={name}>
      <span className="mb-1 block text-neutral-700">{label}</span>
      <input
        type={type}
        name={name}
        value={value}
        onChange={onChange}
        required={required}
        placeholder={placeholder}
        min={min}
        className={`w-full rounded-lg border px-3 py-2 outline-none focus:border-ink ${
          falta ? 'border-red-500 ring-2 ring-red-200' : 'border-neutral-300'
        }`}
      />
    </label>
  );
}
