import { buscarPedidos } from './pedidos.js';

// El mapa del panel: qué secciones hay y qué lleva cada una.
//
// POR QUÉ: el dueño dijo que el panel estaba «muy desordenado» (diciembre de
// 2026). Tenía DOS niveles de pestañas agrupadas, uno dentro de otro: para
// cambiar un precio había que ir a Mi tienda → Editar página → Qué vendo →
// Productos. Ahora hay un solo menú con siete secciones, y lo que más usa
// (pedidos, productos, ventas y promociones) está a un toque.
//
// Vive aparte del dibujo para que una prueba compruebe que no se pierde
// ninguna pantalla al mover cosas de sitio (`pruebas/nav-panel.test.js`).

// Pantallas que pinta el propio panel (Orders.jsx).
export const PANTALLAS_PANEL = [
  'resumen', 'pedidos', 'carritos', 'reclamos', 'visitas', 'impuestos',
  'resenas', 'suscriptores', 'encuestas', 'ofertas', 'promos', 'live',
  'descAuto', 'historial', 'analytics', 'errores',
];

// Pantallas que pinta el editor del catálogo (CatalogEditor.jsx). Antes se
// llegaba a ellas por «Editar página»; ahora cada una tiene su sitio en el
// menú, pero el editor sigue siendo uno solo.
export const PANTALLAS_EDITOR = [
  'productos', 'stock', 'categorias', 'colores', 'tamanos', 'servicios',
  'portafolio', 'aliados', 'branding', 'portada', 'vitrina', 'garantias',
  'config', 'pagos', 'entrega', 'faq', 'encuesta', 'chatbot', 'respaldos',
  'legal', 'integraciones', 'security',
];

export const esDelEditor = (id) => PANTALLAS_EDITOR.includes(id);

/**
 * Las secciones del menú. `icono` es el nombre de un dibujo de NavPanel.jsx.
 * `avisos` (opcional) dice de qué contador sale el globo de cada pantalla, y
 * `urgente` lo pinta en rojo: un pedido por verificar o un reclamo con plazo
 * legal no se pueden quedar escondidos dentro de una sección cerrada.
 */
export const SECCIONES = [
  {
    id: 'inicio',
    label: 'Inicio',
    icono: 'casa',
    items: [{ id: 'resumen', label: 'Resumen del día' }],
  },
  {
    id: 'ventas',
    label: 'Ventas',
    icono: 'bolsa',
    items: [
      { id: 'pedidos', label: 'Pedidos', aviso: 'porVerificar', urgente: true },
      { id: 'carritos', label: 'Carritos abandonados', aviso: 'carritos' },
      { id: 'visitas', label: 'Visitas' },
      { id: 'impuestos', label: 'Impuestos y margen' },
    ],
  },
  {
    id: 'catalogo',
    label: 'Productos',
    icono: 'caja',
    items: [
      { id: 'productos', label: 'Productos y precios', aviso: 'productos', claves: 'precio fotos' },
      { id: 'stock', label: 'Stock' },
      { id: 'categorias', label: 'Categorías' },
      { id: 'colores', label: 'Colores' },
      { id: 'tamanos', label: 'Tamaños' },
      { id: 'servicios', label: 'Servicios' },
      { id: 'portafolio', label: 'Portafolio' },
      { id: 'aliados', label: 'Aliados' },
    ],
  },
  {
    id: 'promos',
    label: 'Promociones',
    icono: 'etiqueta',
    items: [
      { id: 'ofertas', label: 'Ofertas' },
      { id: 'promos', label: 'Códigos de descuento', claves: 'cupon' },
      { id: 'descAuto', label: 'Descuentos automáticos' },
      { id: 'live', label: 'Live' },
      { id: 'historial', label: 'Historial de códigos' },
      { id: 'analytics', label: 'Qué ofertas venden' },
    ],
  },
  {
    id: 'clientes',
    label: 'Clientes',
    icono: 'personas',
    items: [
      { id: 'reclamos', label: 'Reclamos', aviso: 'reclamos', urgente: true },
      { id: 'resenas', label: 'Reseñas', aviso: 'resenas' },
      { id: 'suscriptores', label: 'Suscriptores' },
      { id: 'encuestas', label: 'Encuestas' },
    ],
  },
  {
    id: 'pagina',
    label: 'Mi página',
    icono: 'pantalla',
    items: [
      { id: 'branding', label: 'Logo y colores', claves: 'marca contacto correo pie' },
      { id: 'portada', label: 'Página principal', claves: 'franja anuncio banda eslogan' },
      { id: 'vitrina', label: 'Vitrina animada' },
      { id: 'garantias', label: 'Garantías de portada' },
      { id: 'faq', label: 'Preguntas frecuentes' },
    ],
  },
  {
    id: 'ajustes',
    label: 'Ajustes',
    icono: 'engranaje',
    items: [
      { id: 'config', label: 'Datos de la tienda', claves: 'whatsapp telefono ruc cuotas' },
      { id: 'pagos', label: 'Pagos', claves: 'yape plin tarjeta culqi transferencia qr' },
      { id: 'entrega', label: 'Entrega', claves: 'envio delivery plazo reparto horario' },
      { id: 'encuesta', label: 'Encuesta' },
      { id: 'chatbot', label: 'Entrenar asistente', claves: 'chat bot' },
      { id: 'respaldos', label: 'Copias de seguridad' },
      { id: 'legal', label: 'Legal', claves: 'terminos privacidad politica' },
      { id: 'integraciones', label: 'Integraciones', claves: 'google shopping merchant anuncios catalogo feed' },
      { id: 'security', label: 'Seguridad' },
      { id: 'errores', label: 'Errores', aviso: 'errores', urgente: true },
    ],
  },
];

// Los cinco botones de la barra de abajo en el celular: lo que el dueño dijo
// que más usa. El quinto («Más») abre el menú entero.
export const ATAJOS_MOVIL = [
  { id: 'resumen', label: 'Inicio', icono: 'casa' },
  { id: 'pedidos', label: 'Pedidos', icono: 'bolsa' },
  { id: 'productos', label: 'Productos', icono: 'caja' },
  { id: 'ofertas', label: 'Promos', icono: 'etiqueta' },
];

export function seccionDe(id) {
  return SECCIONES.find((s) => s.items.some((i) => i.id === id)) || SECCIONES[0];
}

export function itemDe(id) {
  for (const s of SECCIONES) {
    const item = s.items.find((i) => i.id === id);
    if (item) return item;
  }
  return null;
}

// Suma de los globos de una sección, y si alguno es urgente.
export function avisosDeSeccion(seccion, contadores) {
  let total = 0;
  let urgente = false;
  for (const i of seccion.items) {
    const n = i.aviso ? contadores[i.aviso] || 0 : 0;
    // El número de productos es informativo: no se suma al globo de la
    // sección, que tiene que significar «aquí hay algo que mirar».
    if (i.aviso === 'productos') continue;
    total += n;
    if (i.urgente && n > 0) urgente = true;
  }
  return { total, urgente };
}

// Lo urgente que NO se ve en la barra de abajo del celular: va como globo
// rojo en el botón «Más» para que un reclamo con plazo no se quede escondido.
export function urgentesFueraDeAtajos(contadores) {
  const atajos = new Set(ATAJOS_MOVIL.map((a) => a.id));
  let total = 0;
  for (const s of SECCIONES) {
    for (const i of s.items) {
      if (i.urgente && !atajos.has(i.id)) total += contadores[i.aviso] || 0;
    }
  }
  return total;
}

const sinTildes = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/**
 * El buscador del panel: una sola caja que encuentra pantallas («pagos»,
 * «yape»), pedidos (código, nombre, teléfono, DNI) y productos (nombre).
 * Pedido del dueño, 08/12/2026: con siete secciones, a veces no sabía en
 * cuál estaba lo que buscaba.
 *
 * Como mucho cinco de cada tipo: es para ir rápido, no para listar.
 */
export function buscarEnPanel(texto, { pedidos = [], productos = [] } = {}) {
  const q = sinTildes(texto).trim();
  if (q.length < 2) return { pantallas: [], pedidos: [], productos: [] };
  const pantallas = [];
  for (const s of SECCIONES) {
    for (const i of s.items) {
      if (sinTildes(`${i.label} ${s.label} ${i.claves || ''}`).includes(q)) pantallas.push({ ...i, seccion: s.label });
    }
  }
  return {
    pantallas: pantallas.slice(0, 5),
    pedidos: buscarPedidos(pedidos, texto).slice(0, 5),
    productos: productos.filter((p) => !p.esServicio && sinTildes(p.name).includes(q)).slice(0, 5),
  };
}
