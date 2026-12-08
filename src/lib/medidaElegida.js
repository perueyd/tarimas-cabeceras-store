// La medida de cama que eligió el cliente, recordada mientras navega.
//
// POR QUÉ: la tienda tiene UNA ficha por modelo y el cliente elige la medida
// dentro (decisión del dueño, 08/12/2026: separar cada medida en su ficha
// multiplicaba por cuatro el trabajo y repartía las reseñas). Para que eso no
// le cueste clics, quien ya dijo «Queen» (en el filtro o en una ficha) ve
// Queen en el siguiente modelo que abre. Se guarda en sessionStorage: solo
// esa pestaña, se borra al cerrarla, y no es un dato personal.

const CLAVE = 'medida-elegida';

export function recordarMedida(id) {
  try {
    if (id) sessionStorage.setItem(CLAVE, id);
  } catch {
    // Sin sessionStorage (modo privado antiguo): simplemente no se recuerda.
  }
}

export function medidaRecordada() {
  try {
    return sessionStorage.getItem(CLAVE);
  } catch {
    return null;
  }
}

/**
 * Con qué medida se abre una ficha: la del enlace (?tamano=) manda, luego la
 * recordada, y si este modelo no viene en ninguna de las dos, la primera que
 * tenga. Nunca devuelve una medida que el producto no vende.
 */
export function medidaInicial({ pedida, recordada, disponibles = [] }) {
  const ids = disponibles.map((s) => (typeof s === 'string' ? s : s.id));
  if (pedida && ids.includes(pedida)) return pedida;
  if (recordada && ids.includes(recordada)) return recordada;
  return ids[0];
}
