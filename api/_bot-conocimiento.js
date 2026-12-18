// Lo que el chatbot SABE de la tienda.
//
// Antes toda su información estaba escrita a mano dentro de api/chatbot.js:
// una lista fija de productos y precios que nadie actualizaba. Cada vez que se
// cambiaba un precio en el panel, el bot seguía dando el viejo — y a un cliente
// se le puede exigir el precio que le prometieron.
//
// Ahora el conocimiento se arma en cada consulta desde el catálogo REAL, y la
// personalidad se edita desde el panel (Editar página → Entrenar chatbot) sin
// tocar código.

import { getCatalog } from './_catalog.js';
import { NOMBRE_ASISTENTE, NOMBRE_TIENDA } from '../src/data/sitio.js';
import { SITIO } from './_sitio.js';
import { cobroDePlan, planesVisibles } from '../src/lib/servicios.js';
import { plazosPorCategoria, reglaParaElAsistente, reglasDeEntrega, TIPO_STOCK } from '../src/lib/entrega.js';
import { aceptaContraEntrega, metodosActivos } from '../src/lib/metodosPago.js';
import { correoCorporativo } from '../src/lib/contacto.js';
import { getEffectivePrice } from '../src/lib/pricing.js';

// «¿Cuánto demora la entrega?», «¿En cuánto tiempo llega?»… (no «¿Cuánto cuesta el envío?»).
const PREGUNTA_DE_PLAZO = /demora|tarda|cu[aá]nto tiempo|cu[aá]ndo (llega|entregan)|plazo/i;

// Cómo se llama cada forma de pago para el cliente.
const NOMBRES_DE_PAGO = {
  // En la web Culqi solo cobra Cuotéalo (18/12/2026); la tarjeta va por link de pago.
  culqi: 'Cuotéalo BCP en la web (cuotas con el BCP, desde S/ 100)',
  yape: 'Yape',
  plin: 'Plin',
  transferencia: 'transferencia bancaria',
  contraEntrega: 'pago contra entrega (en efectivo, al recibir)',
  linkPago: 'link de pago por WhatsApp (Visa, Mastercard, Amex, Diners, Apple Pay, Google Pay, Yape, Plin)',
};

// Plazos y formas de pago salen de la MISMA configuración que usa el pago, no
// de un texto escrito a mano. El 19/11/2026 CHAT-ED le prometía a una tarima
// la regla de las cabeceras («pide hasta las 8 y te llega hoy desde las 5»)
// porque la sacaba de una pregunta frecuente antigua; y una pregunta
// frecuente seguía diciendo «aceptamos tarjeta» con la tarjeta apagada.
function plazosYPagos(catalog) {
  const { products = [], categories = [], storeConfig = {} } = catalog;
  const aLaVenta = new Set(products.filter((p) => !p.oculto && !p.esServicio).map((p) => p.category));
  const tipos = categories.filter((c) => aLaVenta.has(c.id)).map((c) => ({ id: c.id, label: c.label || c.name || c.id }));
  // Lo que el dueño marcó «en stock» se entrega de inmediato: CHAT-ED tiene
  // que saber cuáles son, con su nombre, para no darles el plazo de fabricación.
  const enStock = products.filter((p) => p.enStock && !p.oculto && !p.esServicio).map((p) => p.name);
  if (enStock.length) tipos.push({ id: TIPO_STOCK, label: `En stock (${enStock.join(', ')})` });
  const plazos = plazosPorCategoria(reglasDeEntrega(storeConfig), tipos, reglaParaElAsistente)
    .map((p) => `- ${p.nombre.toUpperCase()}: ${p.texto}`)
    .join('\n');
  // Contra entrega va por producto (Panel → Pagos): CHAT-ED lo ofrece solo
  // para los marcados, con su nombre, y no lo nombra si no hay ninguno.
  const conContraEntrega = products.filter((p) => aceptaContraEntrega(p) && !p.oculto && !p.esServicio).map((p) => p.name);
  const pagos = Object.entries(metodosActivos(storeConfig.paymentMethods))
    .filter(([clave, activo]) => activo && NOMBRES_DE_PAGO[clave] && (clave !== 'contraEntrega' || conContraEntrega.length))
    .map(([clave]) => (clave === 'contraEntrega' ? `${NOMBRES_DE_PAGO[clave]} SOLO en: ${conContraEntrega.join(', ')}` : NOMBRES_DE_PAGO[clave]))
    .join(', ');
  return `PLAZOS DE ENTREGA EN LIMA (regla oficial: si una pregunta frecuente dice otra cosa, vale ESTA):
${plazos}
Cómo usarlos:
- «¿En cuánto llega…?», «¿cuándo llega…?» o «¿demora?» preguntan por el TIEMPO de entrega, no por el precio.
- Contesta con la línea del tipo de producto que preguntan y SOLO con ella: no mezcles las reglas de un tipo con las de otro. Si no dicen cuál, pregúntalo.
- Si el pedido junta productos de varios tipos, vale el plazo más exigente.
- Lo que dice «NO es seguro» no se promete: di que se confirma por WhatsApp.
- A provincias, el tiempo depende de la agencia de envío.

FORMAS DE PAGO QUE SE ACEPTAN HOY (no ofrezcas ninguna otra): ${pagos || 'consultar por WhatsApp'}.`;
}

// Personalidad por defecto. El dueño puede reemplazarla desde el panel.
export const PERSONALIDAD_POR_DEFECTO = `Eres el asistente de ${NOMBRE_TIENDA}, una tienda peruana de muebles a medida.

Tu trabajo es ayudar a quien entra a la web: resolver dudas sobre productos, medidas, colores, precios y entrega, y acompañar hasta la compra.

TONO: cercano y directo, de tú, como un buen vendedor de tienda de barrio: amable pero sin rodeos. Respuestas cortas (2 o 3 frases).`;

// Reglas que NO se pueden desactivar desde el panel: son las que evitan que el
// bot prometa cosas falsas o invente precios.
const REGLAS_FIJAS = `
REGLAS QUE SIEMPRE CUMPLES:
- Te llamas «${NOMBRE_ASISTENTE}», aunque arriba diga otro nombre (como CHAT-ED, el de antes). Eres un asistente virtual AUTOMÁTICO, no una persona: si te lo preguntan, dilo claramente. Los precios y plazos finales son los que muestra la página de pago.
- Usa SOLO los datos de las listas de productos y de servicios de abajo. Si te preguntan por un precio, medida o color que no aparece ahí, di que lo consultas por WhatsApp. NUNCA inventes un precio ni una medida.
- Si no sabes algo, dilo claramente y pasa el WhatsApp. Es mejor eso que inventar.
- No prometas descuentos, plazos ni garantías que no aparezcan en estos datos.
- No pidas ni aceptes datos de tarjeta, contraseñas ni documentos por el chat.
- Responde siempre en español de Perú. Los precios en soles (S/).
- Si das un precio, da EL DE LA MEDIDA QUE TE PIDEN. La lista de abajo trae el precio de cada medida, no uses un rango si te preguntan por una en concreto.
- El número de WhatsApp se escribe EXACTAMENTE como aparece abajo, sin cambiarle los espacios ni agrupar los dígitos de otra forma.`;

// Precio REAL de venta de cada medida: getEffectivePrice, la MISMA función
// que usan la ficha y el cobro. Antes el bot leía sizePricing a secas (el
// precio SIN rebajar) y luego tuvo su propia copia del cálculo; una copia se
// puede desviar del cobro sin que nadie lo note, y a un cliente se le puede
// exigir el precio que le prometieron.
//
// Los recargos de las opciones (patas, tela antifluido…) también van: sin
// ellos el bot cotizaba el precio pelado y el pago salía más caro.
export function resumirProductos(products, sizes, categories = []) {
  const activos = products.filter((p) => !p.oculto && !p.esServicio);
  if (!activos.length) return 'Todavía no hay productos publicados.';

  // El nombre bonito de cada medida ("Queen"), no su id interno ("queen").
  const etiqueta = new Map(sizes.map((s) => [s.id, s.label || s.id]));
  // Y el de cada categoría: antes salía el id en mayúsculas ("CABECERAS-TAP").
  const nombreCat = new Map(categories.map((c) => [c.id, c.label || c.name || c.id]));

  const porCategoria = new Map();
  for (const p of activos) {
    const calculados = Object.keys(p.sizePricing || {})
      .map((sizeId) => ({ sizeId, ...(getEffectivePrice(p, sizeId) || {}) }))
      .filter((x) => x.final > 0);

    // Precio de CADA medida, no un rango: con un rango el bot no podía
    // responder «¿cuánto cuesta la MILÁN en queen?» y mandaba a WhatsApp.
    // Personalizado sin medidas fijas: se cotiza por WhatsApp (src/lib/cotizar.js).
    let precios = p.aMedida ? 'SE COTIZA A MEDIDA: no tiene precio fijo; el cliente manda ancho, alto y fondo por WhatsApp' : 'precio a consultar';
    if (calculados.length) {
      precios = calculados
        .map((x) => `${etiqueta.get(x.sizeId) || x.sizeId} S/ ${x.final}${x.final < x.original ? ' (rebajado)' : ''}`)
        .join(' · ');
      if (p.aMedida) precios += ' · otras medidas: se cotizan por WhatsApp';
    }

    const recargos = (Array.isArray(p.opciones) ? p.opciones : [])
      .map((g) => {
        const valores = (g.valores || [])
          .map((v) => {
            const extra = Math.max(Number(v.precioExtra) || 0, 0);
            return extra > 0 ? `${v.label} +S/ ${extra}` : v.label;
          })
          .filter(Boolean);
        return valores.length ? `${g.label}: ${valores.join(', ')}` : '';
      })
      .filter(Boolean);
    const opciones = recargos.length ? ` | Opciones (se suman al precio): ${recargos.join('; ')}` : '';

    const titulo = nombreCat.get(p.category) || p.category || 'Otros';
    if (!porCategoria.has(titulo)) porCategoria.set(titulo, []);
    porCategoria.get(titulo).push(`- ${p.name}: ${precios}${opciones}`);
  }

  return [...porCategoria]
    .map(([cat, lineas]) => `${String(cat).toUpperCase()}:\n${lineas.join('\n')}`)
    .join('\n\n');
}

// Los planes de servicio, con el mismo cuidado que los productos: el precio
// de un plan que se paga en la web es EL QUE SE COBRA (sale del mismo sitio
// que usa el cobro), y de un plan a cotizar no se da ningún número que el
// dueño no haya escrito.
//
// Sin esto, a quien preguntaba por diseño de interiores el bot le decía que
// la tienda solo vende muebles: tenía prohibido inventar y no conocía los
// servicios.
function resumirServicios(services, products) {
  const planes = planesVisibles(services);
  if (!planes.length) return '';
  return planes
    .map((plan) => {
      const cobro = cobroDePlan(plan, products);
      const precio = cobro
        ? `S/ ${cobro.precio} (precio fijo, se paga en la web)`
        : plan.precioTexto
          ? `${plan.precioTexto} (se cotiza por WhatsApp)`
          : 'se cotiza por WhatsApp';
      const incluye = plan.incluye?.length ? ` Incluye: ${plan.incluye.join('; ')}.` : '';
      return `- ${plan.nombre}${plan.area ? ` [${plan.area}]` : ''}: ${precio}.${incluye}`;
    })
    .join('\n');
}

// Arma el texto completo de instrucciones para el modelo.
export async function construirConocimiento() {
  const catalog = await getCatalog();
  const { products = [], colors = [], sizes = [], categories = [], storeConfig = {}, services = [] } = catalog;
  const servicios = resumirServicios(services, products);
  const bot = storeConfig.bot || {};

  const personalidad = String(bot.personalidad || PERSONALIDAD_POR_DEFECTO).slice(0, 3000);
  const extra = String(bot.instruccionesExtra || '').slice(0, 2000);

  const tamanos = sizes.map((s) => `${s.label}${s.dims ? ` (${s.dims})` : ''}`).join(', ');
  const coloresTxt = colors.map((c) => c.label).join(', ');
  const cats = categories.filter((c) => c.active !== false).map((c) => c.label || c.id).join(', ');
  // El número se guarda en dígitos pegados (51951278010) porque así lo exige
  // el enlace de WhatsApp. Pero si se le entrega así al modelo, lo reparte a su
  // gusto al escribirlo: una respuesta real decía "519 512 78010", que no es
  // el número de nadie. Se le da ya agrupado y se le prohíbe reescribirlo.
  const digitos = String(storeConfig.whatsapp || '51951278010').replace(/\D/g, '');
  const wa = digitos.startsWith('51') && digitos.length === 11
    ? `+51 ${digitos.slice(2, 5)} ${digitos.slice(5, 8)} ${digitos.slice(8)}`
    : `+${digitos}`;

  // Las preguntas frecuentes son texto libre y pueden haberse quedado viejas.
  // Las de PLAZOS se quitan siempre (ya van, al día, en la sección oficial), y
  // con la tarjeta apagada, las que la mencionan. En una prueba real CHAT-ED
  // mezclaba las dos versiones: a una tarima le daba la hora de las cabeceras.
  const sinTarjeta = !metodosActivos(storeConfig.paymentMethods).culqi;
  const correoVentas = correoCorporativo(storeConfig);
  const faq = Array.isArray(storeConfig.faq)
    ? storeConfig.faq
        .filter((f) => !PREGUNTA_DE_PLAZO.test(f.q || f.pregunta || ''))
        .filter((f) => !(sinTarjeta && /tarjeta|culqi/i.test(f.a || f.respuesta || '')))
        .slice(0, 12)
        .map((f) => `P: ${f.q || f.pregunta}\nR: ${f.a || f.respuesta}`)
        .join('\n\n')
    : '';

  return `${personalidad}
${REGLAS_FIJAS}

═══ DATOS REALES DE LA TIENDA (actualizados hoy) ═══

WhatsApp para cotizar y consultar medidas: ${wa}
${correoVentas ? `Ventas corporativas (empresas, compras por volumen, con factura): ${correoVentas}. Si alguien compra para una empresa o en cantidad, dale este correo además del WhatsApp. Escríbelo exactamente así.\n` : ''}Web: ${SITIO}
Categorías: ${cats || 'sin categorías'}

PRODUCTOS Y PRECIOS:
${resumirProductos(products, sizes, categories)}

TAMAÑOS DISPONIBLES: ${tamanos || 'consultar'}

COLORES DE TELA: ${coloresTxt || 'consultar'}

${plazosYPagos(catalog)}

${servicios ? `SERVICIOS (además de los muebles; se ven en ${SITIO}/servicios):\n${servicios}\n` : ''}
${faq ? `PREGUNTAS FRECUENTES (respuestas oficiales de la tienda):\n${faq}\n` : ''}
${extra ? `INDICACIONES ADICIONALES DEL DUEÑO:\n${extra}\n` : ''}
═══ FIN DE LOS DATOS ═══

Recuerda: si algo no está aquí arriba, no te lo inventes — deriva al WhatsApp ${wa}.`;
}
