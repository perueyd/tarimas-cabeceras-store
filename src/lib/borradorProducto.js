// Lo que se escribe en la ficha de un producto no se pierde al recargar.
//
// Pedido del dueño, 20/12/2026: subía las fotos de un colchón, el panel le
// pidió recargar (F5) y eso borraba todo lo que llevaba escrito. Ahora el
// formulario va dejando una copia en ESTE navegador (localStorage) mientras
// se escribe; al volver a abrir el producto ofrece recuperarla. La copia se
// borra al guardar o al cancelar.
//
// Solo son datos de un mueble (nombre, precios, fotos): nada de clientes.

const PREFIJO = 'panel:borrador-producto:';
// Una copia de hace más de una semana ya no es «lo que estaba escribiendo».
const VIGENCIA_MS = 7 * 24 * 60 * 60 * 1000;

/** La clave de cada ficha. Un producto nuevo todavía no tiene id: va a «nuevo». */
export function claveBorrador(id) {
  return PREFIJO + (String(id || '').trim() || 'nuevo');
}

export function guardarBorrador(storage, clave, producto, ahora = Date.now()) {
  try {
    storage.setItem(clave, JSON.stringify({ producto, guardadoEn: ahora }));
  } catch {
    // Navegador sin espacio o en modo privado: se sigue sin copia.
  }
}

/** La copia guardada, o null si no hay, está rota o es demasiado vieja. */
export function leerBorrador(storage, clave, ahora = Date.now()) {
  try {
    const datos = JSON.parse(storage.getItem(clave) || 'null');
    if (!datos?.producto || typeof datos.guardadoEn !== 'number') return null;
    if (ahora - datos.guardadoEn > VIGENCIA_MS) {
      storage.removeItem(clave);
      return null;
    }
    return datos;
  } catch {
    return null;
  }
}

export function borrarBorrador(storage, clave) {
  try {
    storage.removeItem(clave);
  } catch {
    // nada que hacer
  }
}

/** ¿La copia trae algo distinto de lo que se abrió? Si es igual, no se ofrece. */
export function hayCambios(producto, inicial) {
  return JSON.stringify(producto) !== JSON.stringify(inicial);
}

/**
 * Lo mínimo para guardar como borrador (oculto): sin id, nombre y categoría
 * el producto no tiene dirección ni sitio en la lista. Precio, colores y
 * fotos pueden faltar: el borrador no se enseña en la tienda.
 * Devuelve el texto del aviso, o '' si se puede guardar.
 */
export function faltaParaBorrador(p) {
  const falta = [];
  if (!String(p?.id || '').trim()) falta.push('el ID');
  if (!String(p?.name || '').trim()) falta.push('el nombre');
  if (!p?.category) falta.push('la categoría');
  if (!falta.length) return '';
  return `Para guardar como borrador escribe al menos ${falta.join(', ').replace(/, ([^,]*)$/, ' y $1')}.`;
}
