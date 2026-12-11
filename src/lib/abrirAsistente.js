// El chat de clientes ya no tiene botón flotante (pedido del dueño,
// 11/12/2026: con el de WhatsApp basta). Se abre desde el menú con este
// aviso; el chat (ChatbotWidget) lo escucha. Un evento y no un contexto
// porque el chat se carga aparte, cuando hace falta.
export const EVENTO_ABRIR_ASISTENTE = 'abrir-asistente';

export function abrirAsistente() {
  window.dispatchEvent(new Event(EVENTO_ABRIR_ASISTENTE));
}
