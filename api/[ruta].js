// Atiende varias direcciones de /api con UNA SOLA función serverless.
//
// Por qué existe: el plan gratuito (Hobby) de Vercel permite como máximo 12
// funciones por despliegue, y cada archivo suelto dentro de api/ cuenta como
// una. La tienda había llegado a 24, así que Vercel rechazaba TODOS los
// despliegues con "No more than 12 Serverless Functions can be added" y la web
// se quedó congelada en una versión vieja durante días.
//
// La solución sin pagar nada: las direcciones de poco tráfico (todas del panel)
// viven ahora en api/_rutas/. Los archivos que empiezan por "_" no cuentan como
// función. Este despachador las carga bajo demanda.

import { avisarError } from './_alertas.js';
//
// IMPORTANTE: las direcciones NO cambian. /api/newsletter sigue siendo
// /api/newsletter — el navegador y el panel no se enteran de nada.

// El mapa es explícito a propósito: así una petición a /api/loquesea no puede
// intentar cargar un archivo arbitrario del servidor.
const RUTAS = {
  'analytics-ofertas': () => import('./_rutas/analytics-ofertas.js'),
  carritos: () => import('./_rutas/carritos.js'),
  // Vista previa con la foto del producto cuando se comparte el enlace.
  // No la piden los clientes: la piden WhatsApp, Facebook y compañía (ver el
  // rewrite por user-agent en vercel.json).
  compartir: () => import('./_rutas/compartir.js'),
  'culqi-orden': () => import('./_rutas/culqi-orden.js'),
  'culqi-webhook': () => import('./_rutas/culqi-webhook.js'),
  'descuentos-auto': () => import('./_rutas/descuentos-auto.js'),
  encuesta: () => import('./_rutas/encuesta.js'),
  // Errores recientes de la tienda y avisos al teléfono (api/_alertas.js).
  errores: () => import('./_rutas/errores.js'),
  // El catálogo en el formato que leen Google, Meta y TikTok para anunciar.
  feed: () => import('./_rutas/feed.js'),
  historial: () => import('./_rutas/historial.js'),
  // Lo que toca pagarle a la SUNAT y el margen, mes a mes.
  impuestos: () => import('./_rutas/impuestos.js'),
  'derechos-arco': () => import('./_rutas/derechos-arco.js'),
  'jarvis-accion': () => import('./_rutas/jarvis-accion.js'),
  // Registro de quienes ven una transmisión en vivo y la oferta de ese live.
  live: () => import('./_rutas/live.js'),
  newsletter: () => import('./_rutas/newsletter.js'),
  ofertas: () => import('./_rutas/ofertas.js'),
  promo: () => import('./_rutas/promo.js'),
  reclamos: () => import('./_rutas/reclamos.js'),
  // Dejar en cero lo de clientes (pedidos de prueba, visitas…) con copia.
  reiniciar: () => import('./_rutas/reiniciar.js'),
  taller: () => import('./_rutas/taller.js'),
  // Contador de visitas propio: gratis, anónimo y sin terceros.
  visitas: () => import('./_rutas/visitas.js'),
  // Copias de seguridad del catálogo. Existe porque los productos se perdieron
  // una vez y hubo que dictarlos de nuevo.
  respaldos: () => import('./_rutas/respaldos.js'),
};

export default async function handler(req, res) {
  const ruta = String(req.query?.ruta || '').toLowerCase();
  // Solo las rutas propias del mapa: «constructor» o «__proto__» existen en
  // todo objeto de JavaScript y daban un error 500 —con su aviso al
  // teléfono— a quien escribiera /api/constructor.
  const cargar = Object.hasOwn(RUTAS, ruta) ? RUTAS[ruta] : null;

  if (!cargar) {
    return res.status(404).json({ error: `No existe /api/${ruta}` });
  }

  try {
    const modulo = await cargar();
    return await modulo.default(req, res);
  } catch (err) {
    console.error(`Error en /api/${ruta}:`, err?.message, err?.stack);
    await avisarError(`/api/${ruta}`, err?.message, err?.stack).catch(() => {});
    if (res.headersSent) return undefined;
    return res.status(500).json({ error: 'Error interno del servidor.' });
  }
}
