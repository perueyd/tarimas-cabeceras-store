import { diasHabilesRestantes, PLAZO_RECLAMO_DIAS_HABILES } from '../lib/reclamos.js';
// Lo primero que ve el dueño al abrir el panel: qué requiere su atención HOY.
//
// Antes el panel abría con dos gráficas de ventas. Bonitas, pero no dicen qué
// hacer: para enterarse de que había un pedido sin verificar o un reclamo a
// punto de vencer, había que ir entrando pestaña por pestaña. Y los reclamos
// tienen plazo legal de 15 días hábiles — pasarse es sanción.
//
// Cada línea lleva de un toque a donde se resuelve. Si no hay nada urgente, no
// se muestra nada: un panel lleno de avisos verdes enseña a ignorarlos.

const dias = (desde) => Math.floor((Date.now() - new Date(desde).getTime()) / 86400000);

function Aviso({ color, icono, titulo, detalle, accion, onIr }) {
  const estilos = {
    rojo: 'border-red-200 bg-red-50 hover:border-red-400',
    ambar: 'border-amber-200 bg-amber-50 hover:border-amber-400',
    azul: 'border-sky-200 bg-sky-50 hover:border-sky-400',
  }[color];
  const texto = { rojo: 'text-red-900', ambar: 'text-amber-900', azul: 'text-sky-900' }[color];

  return (
    <button
      onClick={onIr}
      className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition ${estilos}`}
    >
      <span className="text-xl" aria-hidden>{icono}</span>
      <span className="min-w-0 flex-1">
        <span className={`block text-sm font-medium ${texto}`}>{titulo}</span>
        {detalle && <span className="block text-xs text-neutral-600">{detalle}</span>}
      </span>
      <span className={`shrink-0 text-xs font-medium ${texto}`}>{accion} →</span>
    </button>
  );
}

export default function QueHacerHoy({
  orders = [],
  reviews = [],
  reclamos = [],
  carritos = [],
  arco = [],
  errores = [],
  ultimaDescarga,
  currencyFormatter,
  onIr,
}) {
  const avisos = [];

  // 1. Pedidos esperando que confirmes el pago. Es dinero ya enviado por el
  //    cliente que sigue sin convertirse en venta.
  const porVerificar = orders.filter((o) => o.estado === 'Pago por verificar');
  if (porVerificar.length) {
    const masViejo = Math.max(...porVerificar.map((o) => dias(o.fecha)));
    avisos.push({
      orden: masViejo >= 1 ? 0 : 2,
      color: masViejo >= 1 ? 'rojo' : 'ambar',
      icono: '💰',
      titulo: `${porVerificar.length} pedido${porVerificar.length > 1 ? 's' : ''} por verificar`,
      detalle:
        masViejo >= 1
          ? `El más antiguo lleva ${masViejo} día${masViejo > 1 ? 's' : ''} esperando`
          : 'Llegaron hoy',
      accion: 'Revisar',
      tab: 'pedidos',
    });
  }

  // 2. Reclamos: 15 días hábiles por ley (DS 101-2022-PCM, ver src/lib/reclamos.js). Pasarse es
  //    sanción de INDECOPI, así que manda sobre cualquier otra cosa.
  const reclamosPend = reclamos.filter((r) => r.estado === 'Pendiente');
  if (reclamosPend.length) {
    const quedan = Math.min(...reclamosPend.map((r) => diasHabilesRestantes(r.fecha)));
    const urgente = quedan <= 4;
    avisos.push({
      orden: urgente ? -1 : 3, // lo legal por delante de todo
      color: urgente ? 'rojo' : 'ambar',
      icono: '📋',
      titulo: `${reclamosPend.length} reclamo${reclamosPend.length > 1 ? 's' : ''} sin responder`,
      detalle:
        quedan < 0
          ? `⚠️ Uno venció hace ${Math.abs(quedan)} día${Math.abs(quedan) > 1 ? 's' : ''} hábil${Math.abs(quedan) > 1 ? 'es' : ''} — plazo legal incumplido`
          : `El más urgente vence en ${quedan} día${quedan !== 1 ? 's' : ''} hábil${quedan !== 1 ? 'es' : ''} (plazo legal: ${PLAZO_RECLAMO_DIAS_HABILES} días hábiles)`,
      accion: 'Responder',
      tab: 'reclamos',
    });
  }

  // 3. Solicitudes ARCO: 10 o 20 días hábiles según el derecho (Ley 29733).
  const arcoPend = arco.filter((s) => s.estado === 'Pendiente');
  if (arcoPend.length) {
    const quedan = Math.min(...arcoPend.map((s) => s.diasRestantes ?? 99));
    avisos.push({
      orden: quedan <= 3 ? -2 : 4,
      color: quedan <= 3 ? 'rojo' : 'ambar',
      icono: '⚖️',
      titulo: `${arcoPend.length} solicitud${arcoPend.length > 1 ? 'es' : ''} sobre datos personales`,
      detalle:
        quedan < 0
          ? '⚠️ Plazo legal vencido'
          : `Vence en ${quedan} día${quedan !== 1 ? 's' : ''} — es obligatorio responder`,
      accion: 'Atender',
      tab: 'reclamos',
    });
  }

  // 4. Reseñas con foto esperando aprobación: no salen en la tienda hasta que
  //    el dueño las mire, así que una buena opinión se queda oculta.
  const porAprobar = reviews.filter((r) => r.aprobada === false);
  if (porAprobar.length) {
    avisos.push({
      orden: 5,
      color: 'azul',
      icono: '⭐',
      titulo: `${porAprobar.length} reseña${porAprobar.length > 1 ? 's' : ''} sin publicar`,
      detalle: 'No se ven en la tienda hasta que las apruebes',
      accion: 'Ver',
      tab: 'resenas',
    });
  }

  // 5. Carritos abandonados: clientes que llegaron hasta el final y no pagaron.
  //    Un WhatsApp a tiempo recupera una parte.
  if (carritos.length) {
    avisos.push({
      orden: 6,
      color: 'azul',
      icono: '🛒',
      titulo: `${carritos.length} carrito${carritos.length > 1 ? 's' : ''} abandonado${carritos.length > 1 ? 's' : ''}`,
      detalle: 'Tienes su teléfono: un mensaje puede cerrar la venta',
      accion: 'Escribir',
      tab: 'carritos',
    });
  }

  // 6. La copia del catálogo en SU computadora.
  //
  //    Las copias automáticas viven en la misma base de datos que el catálogo.
  //    Si esa base falla —que es exactamente lo que pasó cuando se perdieron
  //    los productos y hubo que dictarlos de nuevo uno por uno— las copias se
  //    van con ella. El archivo en su disco duro es lo único que sobrevive, y
  //    es justo lo que es fácil no hacer nunca.
  //
  //    `undefined` significa que el dato todavía no llegó: no se avisa de algo
  //    que no se sabe. `null` sí significa "nunca descargó ninguna".
  if (ultimaDescarga !== undefined) {
    const DIAS = 1000 * 60 * 60 * 24;
    const dias = ultimaDescarga ? Math.floor((Date.now() - new Date(ultimaDescarga).getTime()) / DIAS) : null;
    if (dias === null || dias >= 30) {
      avisos.push({
        orden: dias === null ? -3 : 1, // nunca haberla bajado es lo más urgente de todo
        color: 'ambar',
        icono: '💾',
        titulo: dias === null ? 'Nunca descargaste una copia del catálogo' : `Hace ${dias} días que no bajas una copia`,
        detalle: 'Si la base de datos falla, el archivo en tu PC es lo único que la salva',
        accion: 'Descargar',
        tab: 'respaldos',
      });
    }
  }

  // Errores de las últimas 24 horas. Un cobro sin pedido guardado va primero
  // que todo: hay dinero de un cliente sin rastro en el panel.
  const recientes = errores.filter((e) => dias(e.fecha) < 1);
  if (recientes.length) {
    const grave = recientes.some((e) => e.mensaje.includes('PEDIDO PAGADO SIN GUARDAR'));
    avisos.push({
      orden: grave ? -4 : 1,
      color: grave ? 'rojo' : 'ambar',
      icono: '⚠️',
      titulo: grave
        ? 'Hay un cobro sin pedido guardado'
        : `${recientes.length} error${recientes.length > 1 ? 'es' : ''} en la tienda hoy`,
      detalle: recientes[0].mensaje,
      accion: 'Ver',
      tab: 'errores',
    });
  }

  if (!avisos.length) {
    return (
      <div className="mb-6 rounded-xl border border-green-200 bg-green-50 px-4 py-3">
        <p className="text-sm font-medium text-green-900">
          ✅ Todo al día — no hay nada pendiente de tu parte
        </p>
      </div>
    );
  }

  avisos.sort((a, b) => a.orden - b.orden);

  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-neutral-500">Qué hacer hoy</h2>
      <div className="space-y-2">
        {avisos.map((a, i) => (
          <Aviso key={i} {...a} onIr={() => onIr(a.tab)} />
        ))}
      </div>
    </section>
  );
}
