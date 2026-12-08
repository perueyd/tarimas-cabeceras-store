import { DOCUMENTOS_BOLETA, identidadDe, revisarComprobante } from './documento.js';

// Qué le falta al formulario de pago, en el MISMO orden en que se ve en
// pantalla. Antes el pago solo decía «Completa todos los campos» y el cliente
// tenía que buscar cuál; ahora se le lleva al primero que falta y se le dice
// su nombre (pedido del dueño, 23/11/2026).

const CAMPOS = [
  ['nombre', 'tu nombre completo'],
  ['email', 'tu correo electrónico'],
  ['telefono', 'tu teléfono o WhatsApp'],
  ['direccion', 'la dirección'],
  ['distrito', 'el distrito'],
];

/**
 * El primer campo que falta o está mal, o null si todo está completo.
 * `fechaMinima` (AAAA-MM-DD) es el primer día en que se puede entregar: el
 * calendario del iPhone (Safari) no respeta el `min` del campo y deja tocar
 * días que ya pasaron (lo reportó el dueño, 25/11/2026), así que también se
 * revisa aquí, antes de cobrar.
 * @returns {{ campo: string, mensaje: string } | null}
 */
export function primerCampoQueFalta(form = {}, { fechaMinima = null } = {}) {
  for (const [campo, nombre] of CAMPOS) {
    if (!String(form[campo] || '').trim()) return { campo, mensaje: `Falta ${nombre}.` };
  }
  const factura = form.docTipo === 'factura';
  if (!String(form.docNumero || '').trim()) {
    const doc = factura ? 'RUC' : DOCUMENTOS_BOLETA[identidadDe(form.docIdentidad)];
    return { campo: 'docNumero', mensaje: `Falta tu ${doc === 'RUC' || doc === 'DNI' ? doc : doc.toLowerCase()} para el comprobante.` };
  }
  const errorDoc = revisarComprobante({ tipo: form.docTipo, numero: form.docNumero, razonSocial: form.razonSocial, identidad: form.docIdentidad });
  if (errorDoc) {
    // Con el RUC bien escrito, lo único que puede faltar es la razón social.
    const campo = factura && /razón social/i.test(errorDoc) ? 'razonSocial' : 'docNumero';
    return { campo, mensaje: errorDoc };
  }
  if (!form.entregaFecha) return { campo: 'entregaFecha', mensaje: 'Falta elegir la fecha de entrega.' };
  // Las fechas AAAA-MM-DD se comparan bien como texto.
  if (fechaMinima && form.entregaFecha < fechaMinima) {
    return { campo: 'entregaFecha', mensaje: `Esa fecha ya no se puede cumplir. La más cercana es el ${fechaLegible(fechaMinima)}.` };
  }
  if (!form.entregaHorario) return { campo: 'entregaHorario', mensaje: 'Falta elegir el horario de entrega.' };
  return null;
}

/** «2026-11-26» → «jueves 26 de noviembre», sin depender de la zona del navegador. */
export function fechaLegible(iso) {
  const d = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
}
