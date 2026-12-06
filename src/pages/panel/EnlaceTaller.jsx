import { useState } from 'react';
import { SITIO_URL } from '../../data/sitio.js';

// Enlace privado de «Pedidos por hacer» (/taller), pedido del dueño 06/12/2026:
// ver los pendientes sin escribir la clave, sin datos personales. El enlace no
// se puede volver a ver (solo se guarda su huella): si se pierde o se filtra,
// se crea otro y el anterior deja de funcionar.
export default function EnlaceTaller({ clavePanel }) {
  const [enlace, setEnlace] = useState('');
  const [estado, setEstado] = useState('');

  async function crear() {
    if (!window.confirm('Se creará un enlace nuevo y el anterior dejará de funcionar. ¿Continuar?')) return;
    setEstado('Creando…');
    try {
      const res = await fetch('/api/taller', { method: 'POST', headers: { Authorization: `Bearer ${clavePanel}` } });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'No se pudo crear el enlace.');
      setEnlace(`${SITIO_URL}/taller?k=${data.clave}`);
      setEstado('');
    } catch (err) {
      setEstado(err.message);
    }
  }

  return (
    <details className="mb-4 rounded-lg border border-neutral-200 bg-white p-4 text-sm">
      <summary className="cursor-pointer font-medium">🔗 Pedidos por hacer, sin clave (para ti o tu taller)</summary>
      <p className="mt-2 text-xs text-neutral-500">
        Un enlace privado que muestra los pedidos pendientes solo con distrito, modelo, medida, color y fecha de entrega.
        No muestra nombres, teléfonos, direcciones, DNI ni montos. Guárdalo en tu celular o pásaselo a tu taller.
      </p>
      {enlace ? (
        <div className="mt-3 space-y-2">
          <p className="break-all rounded bg-neutral-50 px-3 py-2 font-mono text-xs">{enlace}</p>
          <button
            type="button"
            onClick={() => navigator.clipboard?.writeText(enlace).then(() => setEstado('Copiado ✓'))}
            className="rounded-lg border border-neutral-300 px-3 py-1.5 text-xs"
          >
            Copiar enlace
          </button>
          <p className="text-xs text-amber-700">Cópialo ahora: por seguridad no se puede volver a mostrar.</p>
        </div>
      ) : (
        <button type="button" onClick={crear} className="mt-3 rounded-lg bg-ink px-3 py-1.5 text-xs font-medium text-white">
          Crear enlace nuevo
        </button>
      )}
      {estado && <p className="mt-2 text-xs text-neutral-600">{estado}</p>}
    </details>
  );
}
