// «Link de pago»: el cliente pide pagar con un link que el dueño crea en su
// app de Culqi Full y le manda por WhatsApp (pedido del dueño, 17/12/2026).
//
// Dos caminos, los dos sin cobro en la web:
// - Desde la ficha del producto: abre WhatsApp con el modelo, la medida, el
//   color y el precio ya escritos, para que el dueño no tenga que preguntar.
// - Desde el pago: método «Link de pago». El pedido se registra en el panel
//   como «Pago por verificar», con el precio que calcula el SERVIDOR; el
//   dueño crea el link por ese monto y lo marca pagado cuando le llegue.

import { currencyFormatter } from '../data/catalog.js';

export const METODO_LINK_DE_PAGO = 'Link de pago';

/** Número de WhatsApp del negocio, solo dígitos (el mismo que usa el botón verde). */
export function whatsappDelNegocio(storeConfig = {}) {
  return String(storeConfig.contacto?.whatsapp || storeConfig.whatsapp || '').replace(/\D/g, '');
}

/** Mensaje para pedir el link desde la ficha de un producto. */
export function mensajePedirLink({ producto, medida, color, color2, opciones = [], cantidad = 1, total }) {
  const partes = [producto];
  if (medida) partes.push(`medida ${medida}`);
  if (color) partes.push(color2 && color2 !== color ? `colores ${color} y ${color2}` : `color ${color}`);
  for (const o of opciones) if (o) partes.push(o);
  if (cantidad > 1) partes.push(`${cantidad} unidades`);
  const precio = Number(total) > 0 ? ` (${currencyFormatter.format(total)})` : '';
  return `Hola, quiero pagar con link de pago: ${partes.join(', ')}${precio}. ¿Me lo envían, por favor?`;
}

/** Enlace de WhatsApp con el mensaje ya escrito, o null si no hay número. */
export function enlaceWhatsApp(numero, mensaje) {
  const n = String(numero || '').replace(/\D/g, '');
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(mensaje)}` : null;
}

/** Mensaje que el cliente manda al registrar un pedido con «Link de pago». */
export function mensajePedidoConLink({ nombre, codigo, monto }) {
  return `Hola, soy ${nombre}. Acabo de hacer mi pedido *${codigo}* por ${currencyFormatter.format(monto)} y elegí pagar con link de pago. ¿Me lo envían, por favor?`;
}
