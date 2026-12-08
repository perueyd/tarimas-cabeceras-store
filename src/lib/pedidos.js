// Qué cuenta como venta, en un solo sitio.
//
// Parece una tontería —dos nombres de estado— pero de esto dependen cosas que
// no pueden discrepar entre sí:
//
//   · el total de "Ventas confirmadas" del panel,
//   · las gráficas de ventas por día y por producto,
//   · la hoja de cálculo que se descarga,
//   · y el IGV y la renta que se le declaran a la SUNAT.
//
// Si el panel contara un pedido que la declaración no cuenta, el dueño vería
// un número en pantalla y otro distinto al pagar impuestos, sin forma de saber
// cuál creer. Estaba escrito por duplicado (una copia en el panel y otra en
// api/_impuestos.js) hasta que se juntaron aquí.

// Los estados en los que el dinero YA entró. Tienen que existir de verdad en
// ESTADOS_VALIDOS de api/orders.js — hay una prueba que lo comprueba.
//
// "Pago por verificar" no cuenta: todavía puede caerse. "Cancelado" tampoco:
// ya se cayó. Declarar IGV por cualquiera de los dos es pagar impuestos por
// dinero que no se cobró.
export const ESTADOS_DE_VENTA = ['Pagado', 'Entregado'];

/**
 * Cuánto se paga por adelantado y cuánto queda para la entrega.
 *
 * POR QUÉ EXISTE EL ADELANTO: los muebles se fabrican a medida. Si el cliente
 * pide una cabecera King antifluido morada y luego no recibe, esa pieza no se
 * le vende a nadie más — es del color y la tela que pidió él. Sin adelanto, el
 * cliente no arriesga nada y el taller lo arriesga todo. Con medio pago por
 * delante, el material está cubierto y quien paga, recibe.
 *
 * El porcentaje lo pone el dueño en el panel. En 0 no hay adelanto y se cobra
 * todo al entregar.
 *
 * Se redondea a céntimos y el saldo se calcula RESTANDO, nunca con un segundo
 * porcentaje: así adelanto + saldo da exactamente el total, sin un céntimo
 * suelto que luego nadie sabe de dónde salió.
 */
export function partirPago(total, porcentaje) {
  const t = Math.round((Number(total) || 0) * 100);
  const pct = Math.min(Math.max(Number(porcentaje) || 0, 0), 100);
  const adelanto = Math.round((t * pct) / 100);
  return { adelanto: adelanto / 100, saldo: (t - adelanto) / 100 };
}

export function esVenta(pedido) {
  // Un pago de PRUEBA de Culqi no es una venta: inflaba «Ventas confirmadas».
  return ESTADOS_DE_VENTA.includes(pedido?.estado) && !pedido?.prueba;
}

// Los estados por los que se puede filtrar la lista del panel, en el orden en
// que se muestran. `estado` vacío = "Todos".
//
// Está aquí y no junto a los botones porque antes existía DOS veces: una lista
// para pintar los botones y un `if` aparte para decidir qué pedidos se veían.
// Al añadir un estado había que acordarse de tocar las dos, y si no coincidían
// el botón existía pero no filtraba nada — una pestaña que al pulsarla decía
// "no hay pedidos" teniéndolos.
//
// Los nombres tienen que existir en ESTADOS_VALIDOS de api/orders.js; hay una
// prueba que lo comprueba, porque una letra de más aquí no da ningún error:
// simplemente el filtro sale siempre vacío.
export const FILTROS_PEDIDO = [
  { id: 'todos', label: 'Todos' },
  { id: 'pendientes', label: 'Por verificar', estado: 'Pago por verificar', urgente: true },
  { id: 'pagados', label: 'Pagados', estado: 'Pagado' },
  { id: 'entregados', label: 'Entregados', estado: 'Entregado' },
  { id: 'cancelados', label: 'Cancelados', estado: 'Cancelado' },
];

export function filtrarPedidos(pedidos = [], filtro) {
  const estado = FILTROS_PEDIDO.find((f) => f.id === filtro)?.estado;
  return estado ? pedidos.filter((p) => p.estado === estado) : pedidos;
}

// El paso que toca después en un pedido, para el botón grande de su ficha.
//
// POR QUÉ: en el celular, confirmar un pago era abrir un desplegable pequeño
// y elegir «Pagado» entre cuatro estados (pedido del dueño, 08/12/2026). Lo
// normal es avanzar un paso: verificar → pagado → entregado. Los demás
// cambios (cancelar, volver atrás) siguen en el desplegable.
const SIGUIENTE = {
  'Pago por verificar': { estado: 'Pagado', label: 'Confirmar pago' },
  Pagado: { estado: 'Entregado', label: 'Marcar entregado' },
};

export function siguientePaso(estado) {
  return SIGUIENTE[estado] || null;
}

// Quita tildes y mayúsculas para que «jose» encuentre a «José».
function normalizar(texto) {
  return String(texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

/**
 * Busca pedidos por código, nombre, teléfono o documento.
 *
 * Con cientos de pedidos, encontrar el del cliente que está escribiendo por
 * WhatsApp era bajar y bajar. El teléfono se compara solo por sus cifras:
 * el cliente escribe «987 654 321» y el pedido guarda «+51987654321».
 */
export function buscarPedidos(pedidos = [], texto = '') {
  const q = normalizar(texto).trim();
  if (!q) return pedidos;
  const cifras = q.replace(/\D/g, '');
  return pedidos.filter((p) => {
    if (normalizar(p.code).includes(q) || normalizar(p.nombre).includes(q)) return true;
    if (normalizar(p.razonSocial).includes(q)) return true;
    if (cifras.length >= 4) {
      const tel = String(p.telefono || '').replace(/\D/g, '');
      if (tel.includes(cifras) || String(p.docNumero || '').includes(cifras)) return true;
    }
    return false;
  });
}

const DIA_MS = 24 * 60 * 60 * 1000;

/**
 * Ventas de los últimos 7 días contra los 7 anteriores, para el Inicio
 * (pedido del dueño, 08/12/2026: «¿vendo más o menos que la semana pasada?»).
 *
 * Son siete días corridos hacia atrás desde ahora, no «semana de lunes a
 * domingo»: así un lunes por la mañana no compara medio día contra una
 * semana entera. Se suma en céntimos para que no aparezcan decimales sueltos.
 *
 * `cambio` es el porcentaje redondeado, o null si la semana anterior no tuvo
 * ventas (no se puede decir «infinitamente más»).
 */
export function compararSemanas(pedidos = [], ahora = Date.now()) {
  let esta = 0;
  let anterior = 0;
  for (const p of pedidos) {
    if (!esVenta(p)) continue;
    const t = new Date(p.fecha).getTime();
    if (!Number.isFinite(t) || t > ahora) continue;
    const centimos = Math.round((Number(p.monto) || 0) * 100);
    if (t > ahora - 7 * DIA_MS) esta += centimos;
    else if (t > ahora - 14 * DIA_MS) anterior += centimos;
  }
  const cambio = anterior > 0 ? Math.round(((esta - anterior) / anterior) * 100) : null;
  return { estaSemana: esta / 100, semanaAnterior: anterior / 100, cambio };
}
