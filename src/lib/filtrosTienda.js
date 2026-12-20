// Filtros de la tienda por marca, firmeza y tipo, orden por precio y el texto
// de arriba de cada categoría (pedido del dueño, 20/12/2026).
//
// Los filtros salen de las ESPECIFICACIONES que el dueño ya carga en cada
// ficha («Marca», «Firmeza», «Resortes», «Relleno»): no hay que llenar nada
// aparte. Un filtro solo aparece si en lo que se está mirando hay al menos
// dos opciones distintas; por eso hoy salen en Colchones y no en Cabeceras,
// y saldrán solos el día que haya chapas de varias marcas.

import { getEffectivePrice } from './pricing.js';

/** Una especificación por su nombre, sin importar mayúsculas ni el formato guardado. */
export function especificacion(producto, nombre) {
  const specs = producto?.specs;
  const filas = Array.isArray(specs)
    ? specs.map((s) => [s?.label, s?.value])
    : specs && typeof specs === 'object'
      ? Object.entries(specs).map(([k, v]) => (v && typeof v === 'object' ? [v.label, v.value] : [k, v]))
      : [];
  const buscado = nombre.toLowerCase();
  const fila = filas.find(([k]) => String(k || '').trim().toLowerCase() === buscado);
  const valor = String(fila?.[1] ?? '').trim();
  return valor || null;
}

// Con mayúscula inicial: «firme» y «Firme» son la misma opción.
const capital = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : t);

export function marcaDe(p) {
  return especificacion(p, 'Marca');
}

export function firmezaDe(p) {
  const f = especificacion(p, 'Firmeza');
  return f ? capital(f.split(/[(,–—-]/)[0].trim()) : null;
}

// El tipo se deduce de lo escrito en «Resortes» (que está con varias
// grafías: «Bonell», «Bicónicos Bonnell»…). Sin resortes y con relleno de
// espuma, es de espuma.
export function tipoDe(p) {
  const resortes = especificacion(p, 'Resortes') || '';
  if (/pocket/i.test(resortes)) return 'Resortes Pocket';
  if (/bon+el|bic[oó]nic/i.test(resortes)) return 'Resortes Bonnell';
  if (!resortes && /espuma/i.test(especificacion(p, 'Relleno') || '')) return 'Espuma';
  return null;
}

export const FILTROS = [
  { id: 'marca', label: 'Marca', de: marcaDe },
  { id: 'firmeza', label: 'Firmeza', de: firmezaDe },
  { id: 'tipo', label: 'Tipo', de: tipoDe },
];

/**
 * Los filtros que tiene sentido enseñar para estos productos, con sus
 * opciones (de la más común a la menos). Menos de dos opciones = no se enseña.
 */
export function filtrosDisponibles(productos) {
  return FILTROS.map((f) => {
    const cuenta = new Map();
    for (const p of productos) {
      const v = f.de(p);
      if (v) cuenta.set(v, (cuenta.get(v) || 0) + 1);
    }
    const opciones = [...cuenta.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'))
      .map(([v]) => v);
    return { id: f.id, label: f.label, opciones };
  }).filter((f) => f.opciones.length > 1);
}

/** Deja los productos que cumplen lo elegido ({ marca: 'Drimer', ... }). */
export function aplicarFiltros(productos, elegidos) {
  const activos = FILTROS.filter((f) => elegidos?.[f.id]);
  if (!activos.length) return productos;
  return productos.filter((p) => activos.every((f) => f.de(p) === elegidos[f.id]));
}

/** El precio que enseña la tarjeta: el de la medida elegida o el más barato. */
export function precioDeTarjeta(p, sizeId) {
  const medidas = Object.keys(p?.sizePricing || {});
  const ids = sizeId && p?.sizePricing?.[sizeId] != null ? [sizeId] : medidas;
  const precios = ids.map((id) => getEffectivePrice(p, id)?.final).filter((n) => n > 0);
  return precios.length ? Math.min(...precios) : null;
}

/**
 * 'menor' o 'mayor' precio. Lo que no tiene precio (se cotiza) va al final
 * en los dos casos. Sin orden, se queda el del dueño.
 */
export function ordenarPorPrecio(productos, orden, sizeId) {
  if (orden !== 'menor' && orden !== 'mayor') return productos;
  const signo = orden === 'menor' ? 1 : -1;
  return [...productos].sort((a, b) => {
    const pa = precioDeTarjeta(a, sizeId);
    const pb = precioDeTarjeta(b, sizeId);
    if (pa == null && pb == null) return 0;
    if (pa == null) return 1;
    if (pb == null) return -1;
    return (pa - pb) * signo;
  });
}

// «Drimer, Forli y Hurtado»
function enumerar(lista) {
  if (lista.length <= 1) return lista.join('');
  return `${lista.slice(0, -1).join(', ')} y ${lista[lista.length - 1]}`;
}

/**
 * Título y frase de arriba de la tienda. Lo que se revende (todo lleva
 * «Marca», como los colchones) no es «a tu medida» ni cambia de color: decirlo
 * sería publicidad engañosa (Ley 29571). Las marcas salen de los productos,
 * así una marca nueva aparece sola en el texto.
 *
 * `fraseGuardada`: la que el dueño escribió en Panel → Categorías. Manda
 * sobre la automática (20/12/2026: quería nombrar solo algunas marcas).
 */
export function textosDeCategoria(nombre, productos, fraseGuardada = '') {
  const t = textosAutomaticos(nombre, productos);
  const propia = String(fraseGuardada || '').trim();
  return propia ? { ...t, frase: propia } : t;
}

function textosAutomaticos(nombre, productos) {
  // Basta con que la mayoría lleve marca: un colchón sin la especificación
  // (hoy el «de espuma») no puede devolverle a toda la página el «a tu medida».
  const conMarca = productos.filter((p) => marcaDe(p)).length * 2 > productos.length;
  if (conMarca) {
    const marcas = marcasPorCantidad(productos);
    return {
      titulo: nombre,
      frase: `${nombre} de marcas como ${enumerar(marcas)}, con garantía del fabricante. Entrega en Lima.`,
    };
  }
  const conColor = productos.some((p) => p.tintable);
  return {
    titulo: `${nombre} a tu medida`,
    frase: conColor
      ? 'Elige el tamaño y el color, y visualiza el cambio al instante. Envíos a todo el Perú.'
      : 'Elige el tamaño que necesitas. Envíos a todo el Perú.',
  };
}

function marcasPorCantidad(productos) {
  const cuenta = new Map();
  for (const p of productos) {
    const m = marcaDe(p);
    if (m) cuenta.set(m, (cuenta.get(m) || 0) + 1);
  }
  return [...cuenta.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es')).map(([m]) => m);
}
