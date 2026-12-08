import { useEffect, useRef, useState } from 'react';

// El botón «⋮» de cada producto: guarda lo que se usa poco (duplicar, mover,
// eliminar) para que la fila no sea un muro de cinco botones. Antes, en el
// celular, los botones se partían en dos líneas y «Eliminar» quedaba suelto
// debajo, fácil de tocar sin querer (dueño, 08/12/2026).
//
// acciones: [{ label, onClick, peligro? }]
export default function MenuAcciones({ acciones, etiqueta = 'Más acciones' }) {
  const [abierto, setAbierto] = useState(false);
  const caja = useRef(null);

  useEffect(() => {
    if (!abierto) return undefined;
    const fuera = (e) => { if (!caja.current?.contains(e.target)) setAbierto(false); };
    const tecla = (e) => { if (e.key === 'Escape') setAbierto(false); };
    document.addEventListener('pointerdown', fuera);
    document.addEventListener('keydown', tecla);
    return () => {
      document.removeEventListener('pointerdown', fuera);
      document.removeEventListener('keydown', tecla);
    };
  }, [abierto]);

  return (
    <div ref={caja} className="relative" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        aria-label={etiqueta}
        aria-expanded={abierto}
        onClick={() => setAbierto((v) => !v)}
        className="flex h-9 w-9 items-center justify-center rounded-lg border border-neutral-300 bg-white text-lg leading-none text-neutral-600 hover:border-ink"
      >
        ⋮
      </button>
      {abierto && (
        <ul role="menu" className="absolute right-0 top-10 z-20 w-48 overflow-hidden rounded-xl border border-neutral-200 bg-white py-1 text-sm shadow-lg">
          {acciones.map((a) => (
            <li key={a.label}>
              <button
                type="button"
                role="menuitem"
                onClick={() => { setAbierto(false); a.onClick(); }}
                className={`block w-full px-4 py-2.5 text-left hover:bg-neutral-50 ${a.peligro ? 'text-red-600' : 'text-neutral-800'}`}
              >
                {a.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
