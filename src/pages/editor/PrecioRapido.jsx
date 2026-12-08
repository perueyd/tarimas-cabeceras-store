import { useState } from 'react';
import { revisarPreciosRapidos } from '../../lib/precioRapido.js';

// Cambiar los precios de un producto desde la lista, sin abrir la ficha
// entera. Las reglas viven en src/lib/precioRapido.js (con pruebas).
export default function PrecioRapido({ producto, catalog, api, flash, onCerrar }) {
  const ids = Object.keys(producto.sizePricing || {});
  const [escritos, setEscritos] = useState(() =>
    Object.fromEntries(ids.map((id) => [id, String(producto.sizePricing[id])]))
  );
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const nombreDe = (id) => catalog.getSizeById?.(id)?.label || id;

  async function guardar() {
    const r = revisarPreciosRapidos(escritos, producto.offerPricing, nombreDe);
    if (r.error) { setError(r.error); return; }
    setGuardando(true);
    try {
      await api('POST', 'product', { ...producto, sizePricing: r.precios });
      flash(`Precios de "${producto.name}" guardados.`);
      onCerrar();
    } catch (err) {
      setError(err.message);
    } finally {
      setGuardando(false);
    }
  }

  if (!ids.length) {
    return (
      <div className="mt-3 rounded-lg bg-neutral-50 p-3 text-xs text-neutral-600" onClick={(e) => e.stopPropagation()}>
        Este producto no tiene medidas con precio{producto.aMedida ? ' (se cotiza a medida)' : ''}. Ábrelo con «Editar» para ponérselas.
        <button type="button" onClick={onCerrar} className="ml-2 underline">Cerrar</button>
      </div>
    );
  }

  return (
    // Sin arrastrar ni seleccionar la fila al tocar dentro.
    <div
      className="mt-3 cursor-default rounded-lg border border-neutral-200 bg-neutral-50 p-3"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      draggable={false}
      onDragStart={(e) => { e.preventDefault(); e.stopPropagation(); }}
    >
      <p className="mb-2 text-xs font-medium text-neutral-700">Precios con IGV incluido</p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {ids.map((id) => (
          <label key={id} className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-sm">
            <span className="min-w-0 truncate text-neutral-700">
              {nombreDe(id)}
              {producto.offerPricing?.[id] > 0 && (
                <span className="ml-1 text-[11px] text-red-600">oferta S/ {Number(producto.offerPricing[id]).toFixed(2)}</span>
              )}
            </span>
            <span className="flex shrink-0 items-center gap-1">
              <span className="text-neutral-400">S/</span>
              <input
                type="text"
                inputMode="decimal"
                value={escritos[id]}
                onChange={(e) => { setEscritos((v) => ({ ...v, [id]: e.target.value })); setError(''); }}
                onKeyDown={(e) => { if (e.key === 'Enter') guardar(); if (e.key === 'Escape') onCerrar(); }}
                aria-label={`Precio de ${nombreDe(id)}`}
                className="w-24 rounded-lg border border-neutral-300 px-2 py-1.5 text-right tabular-nums outline-none focus:border-ink"
              />
            </span>
          </label>
        ))}
      </div>
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={guardar}
          disabled={guardando}
          className="min-h-[2.5rem] flex-1 rounded-lg bg-ink px-4 text-sm font-semibold text-white disabled:opacity-50 sm:flex-none"
        >
          {guardando ? 'Guardando…' : 'Guardar precios'}
        </button>
        <button type="button" onClick={onCerrar} className="min-h-[2.5rem] rounded-lg border border-neutral-300 bg-white px-4 text-sm">
          Cancelar
        </button>
      </div>
    </div>
  );
}
