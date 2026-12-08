import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { buscarEnPanel } from '../lib/navPanel.js';

// La caja de búsqueda del panel (la lógica, con pruebas, está en
// `buscarEnPanel`). Se abre con la lupa de la cabecera, o con «/» en la
// computadora. Va colgada de <body> por lo mismo que el menú del celular: la
// cabecera tiene un desenfoque de fondo que descoloca lo que es «fijo».
export default function BuscadorPanel({ abierto, onCerrar, pedidos, productos, onElegir, currencyFormatter }) {
  const [texto, setTexto] = useState('');
  const campo = useRef(null);

  useEffect(() => {
    if (!abierto) return undefined;
    setTexto('');
    // El teclado del celular sale solo al enfocar el campo.
    setTimeout(() => campo.current?.focus(), 0);
    const tecla = (e) => { if (e.key === 'Escape') onCerrar(); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [abierto, onCerrar]);

  if (!abierto) return null;
  const r = buscarEnPanel(texto, { pedidos, productos });
  const hay = r.pantallas.length + r.pedidos.length + r.productos.length > 0;
  const elegir = (tipo, cosa) => { onCerrar(); onElegir(tipo, cosa); };

  const fila = 'flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-neutral-100';
  return createPortal(
    <div className="fixed inset-0 z-[60] bg-black/40 p-3 sm:p-10" onMouseDown={(e) => { if (e.target === e.currentTarget) onCerrar(); }} role="dialog" aria-modal="true" aria-label="Buscar en el panel">
      <div className="mx-auto max-w-xl overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center gap-2 border-b border-neutral-200 px-4">
          <input
            ref={campo}
            type="search"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Busca un pedido, un producto o una sección…"
            aria-label="Buscar en el panel"
            className="min-w-0 flex-1 py-4 text-base outline-none"
          />
          <button type="button" onClick={onCerrar} className="shrink-0 rounded-lg px-2 py-1 text-sm text-neutral-500 hover:bg-neutral-100">
            Cerrar
          </button>
        </div>
        <div className="max-h-[65dvh] overflow-y-auto p-2">
          {texto.trim().length < 2 && (
            <p className="px-3 py-6 text-center text-sm text-neutral-500">
              Ejemplos: «CA-1023», «José», «987 654 321», «cabecera», «yape», «entrega».
            </p>
          )}
          {texto.trim().length >= 2 && !hay && (
            <p className="px-3 py-6 text-center text-sm text-neutral-500">No encontré nada con «{texto.trim()}».</p>
          )}
          {r.pedidos.length > 0 && (
            <Grupo titulo="Pedidos">
              {r.pedidos.map((o) => (
                <button key={o.code} type="button" onClick={() => elegir('pedido', o)} className={fila}>
                  <span className="min-w-0 truncate"><span className="font-mono text-xs text-neutral-500">{o.code}</span> · {o.nombre}</span>
                  <span className="shrink-0 text-xs text-neutral-500">{o.estado} · {currencyFormatter.format(o.monto || 0)}</span>
                </button>
              ))}
            </Grupo>
          )}
          {r.productos.length > 0 && (
            <Grupo titulo="Productos">
              {r.productos.map((p) => (
                <button key={p.id} type="button" onClick={() => elegir('producto', p)} className={fila}>
                  <span className="min-w-0 truncate">{p.name}</span>
                  {p.oculto && <span className="shrink-0 text-xs text-neutral-500">Oculto</span>}
                </button>
              ))}
            </Grupo>
          )}
          {r.pantallas.length > 0 && (
            <Grupo titulo="Secciones del panel">
              {r.pantallas.map((i) => (
                <button key={i.id} type="button" onClick={() => elegir('pantalla', i)} className={fila}>
                  <span>{i.label}</span>
                  <span className="shrink-0 text-xs text-neutral-500">{i.seccion}</span>
                </button>
              ))}
            </Grupo>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Grupo({ titulo, children }) {
  return (
    <div className="mb-2">
      <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-neutral-400">{titulo}</p>
      {children}
    </div>
  );
}
