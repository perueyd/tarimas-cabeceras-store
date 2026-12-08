// «Cambiar precios» sin abrir la ficha del producto (pedido del dueño,
// 08/12/2026: cambiar un precio era abrir un formulario de diez secciones).
//
// Aquí solo se decide si lo escrito se puede guardar. Las reglas son las
// mismas que en la ficha completa: un precio es un número mayor que cero, y
// una oferta tiene que quedar POR DEBAJO del precio normal — si no, la tienda
// anunciaría como rebaja un precio igual o más caro (Ley 29571).

/**
 * escritos: { idMedida: 'texto del campo' }
 * ofertas:  { idMedida: número } (las que ya tiene el producto)
 * Devuelve { precios } listo para guardar, o { error } en palabras sencillas.
 */
export function revisarPreciosRapidos(escritos = {}, ofertas = {}, nombreDe = (id) => id) {
  const precios = {};
  for (const [id, texto] of Object.entries(escritos)) {
    const limpio = String(texto ?? '').replace(',', '.').trim();
    const n = Number(limpio);
    if (!limpio || !Number.isFinite(n) || n <= 0) {
      return { error: `El precio de ${nombreDe(id)} tiene que ser un número mayor que cero.` };
    }
    const redondo = Math.round(n * 100) / 100;
    const oferta = Number(ofertas[id]);
    if (oferta > 0 && oferta >= redondo) {
      return {
        error: `${nombreDe(id)} tiene una oferta de S/ ${oferta.toFixed(2)}: el precio normal tiene que ser mayor. Cambia la oferta en «Editar».`,
      };
    }
    precios[id] = redondo;
  }
  if (!Object.keys(precios).length) return { error: 'Este producto no tiene medidas con precio.' };
  return { precios };
}
