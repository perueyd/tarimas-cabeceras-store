import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ATAJOS_MOVIL, SECCIONES, avisosDeSeccion, seccionDe, urgentesFueraDeAtajos,
} from '../lib/navPanel.js';

// La navegación del panel. El mapa (qué hay en cada sección) está en
// `src/lib/navPanel.js`; aquí solo se dibuja, de dos maneras:
//
// - En la computadora, un menú fijo a la izquierda con TODO a la vista.
// - En el celular, una barra abajo con lo que más se usa (al alcance del
//   pulgar) y un botón «Más» que abre el menú entero. Antes el celular
//   enseñaba cuatro tarjetas de números y dos filas de pestañas cortadas
//   («Mi tien…») antes de llegar a nada.

// Dibujos de trazo simple: se ven igual en cualquier teléfono, cosa que no
// pasa con los emojis, y le dan al panel un aire más actual.
const ICONOS = {
  casa: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-9.5Z',
  bolsa: 'M5 8h14l-1 12H6L5 8Zm4 0V6a3 3 0 0 1 6 0v2',
  caja: 'M3 7.5 12 3l9 4.5v9L12 21l-9-4.5v-9Zm0 0 9 4.5m0 0 9-4.5M12 12v9',
  etiqueta: 'M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9-9-9Zm5-4.5h.01',
  personas: 'M16 20v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1m18 0v-1a4 4 0 0 0-3-3.87M15 3.13a4 4 0 0 1 0 7.75M13.5 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  pantalla: 'M3 5h18v12H3V5Zm5 16h8m-4-4v4',
  engranaje: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7.5 7.5 0 0 0-2-1.2L14.5 3h-4l-.4 2.6a7.5 7.5 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7.5 7.5 0 0 0 2 1.2l.4 2.6h4l.4-2.6a7.5 7.5 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z',
  mas: 'M4 6h16M4 12h16M4 18h16',
};

function Icono({ nombre, className = 'h-5 w-5' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={ICONOS[nombre]} />
    </svg>
  );
}

function Globo({ n, urgente, sobreOscuro = false }) {
  if (!n) return null;
  return (
    <span
      className={`ml-auto inline-flex min-w-[1.25rem] justify-center rounded-full px-1.5 py-0.5 text-[11px] font-semibold leading-none tabular-nums ${
        urgente ? 'bg-red-600 text-white' : sobreOscuro ? 'bg-white/20 text-white' : 'bg-neutral-200 text-neutral-700'
      }`}
    >
      {n}
    </span>
  );
}

// La lista entera de secciones. La usan el menú de la computadora y el
// «Más» del celular: así los dos enseñan siempre lo mismo.
function ListaDeSecciones({ activa, onElegir, contadores }) {
  return (
    <nav className="space-y-5" aria-label="Secciones del panel">
      {SECCIONES.map((s) => {
        const { total, urgente } = avisosDeSeccion(s, contadores);
        return (
          <div key={s.id}>
            <p className="mb-1.5 flex items-center gap-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
              <Icono nombre={s.icono} className="h-4 w-4" />
              {s.label}
              {urgente && <span className="h-1.5 w-1.5 rounded-full bg-red-600" aria-label={`${total} urgente`} />}
            </p>
            <ul className="space-y-0.5">
              {s.items.map((i) => {
                const puesta = i.id === activa;
                return (
                  <li key={i.id}>
                    <button
                      type="button"
                      onClick={() => onElegir(i.id)}
                      aria-current={puesta ? 'page' : undefined}
                      className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition ${
                        puesta ? 'bg-ink font-medium text-white' : 'text-neutral-700 hover:bg-neutral-100'
                      }`}
                    >
                      <span className="truncate">{i.label}</span>
                      <Globo n={i.aviso ? contadores[i.aviso] : 0} urgente={i.urgente} sobreOscuro={puesta} />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

// Computadora: menú fijo a la izquierda. Se queda quieto al bajar por una
// lista larga de pedidos, y tiene su propio scroll si no cabe.
export function MenuDelPanel({ activa, onElegir, contadores }) {
  return (
    <aside className="hidden lg:block">
      <div className="sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto pb-6 pr-1">
        <ListaDeSecciones activa={activa} onElegir={onElegir} contadores={contadores} />
      </div>
    </aside>
  );
}

// Celular: las pantallas hermanas de la que está abierta, en una fila que
// se desliza. Sin esto, pasar de Productos a Stock obligaba a abrir el menú.
export function HermanasEnMovil({ activa, onElegir, contadores }) {
  const seccion = seccionDe(activa);
  const fila = useRef(null);
  useEffect(() => {
    fila.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [activa]);
  if (seccion.items.length < 2) return null;
  return (
    <div ref={fila} className="fila-deslizable -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:hidden">
      {seccion.items.map((i) => {
        const puesta = i.id === activa;
        return (
          <button
            key={i.id}
            type="button"
            onClick={() => onElegir(i.id)}
            aria-current={puesta ? 'page' : undefined}
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm transition ${
              puesta ? 'border-ink bg-ink text-white' : 'border-neutral-200 bg-white text-neutral-700'
            }`}
          >
            {i.label}
            <Globo n={i.aviso ? contadores[i.aviso] : 0} urgente={i.urgente} sobreOscuro={puesta} />
          </button>
        );
      })}
    </div>
  );
}

// Celular: la barra de abajo. Botones grandes (más de 44 px de alto, lo que
// recomiendan Apple y Google para un dedo) y el globo rojo de lo urgente.
export function BarraDelPanel({ activa, onElegir, contadores }) {
  const [abierto, setAbierto] = useState(false);
  const seccionActiva = seccionDe(activa).id;
  const urgentesEnMas = urgentesFueraDeAtajos(contadores);

  // Cerrar con la tecla Escape y no dejar que la página se mueva detrás.
  useEffect(() => {
    if (!abierto) return undefined;
    const alPulsar = (e) => { if (e.key === 'Escape') setAbierto(false); };
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', alPulsar);
    return () => {
      document.body.style.overflow = antes;
      window.removeEventListener('keydown', alPulsar);
    };
  }, [abierto]);

  function elegir(id) {
    setAbierto(false);
    onElegir(id);
  }

  // Va colgada de <body>: la cabecera del panel tiene un desenfoque de
  // fondo, y eso hace que algo «fijo» dentro de ella se coloque mal.
  return createPortal(
    <>
      <nav
        aria-label="Atajos del panel"
        className="fixed inset-x-0 bottom-0 z-50 border-t border-neutral-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-5">
          {ATAJOS_MOVIL.map((a) => {
            const puesta = seccionDe(a.id).id === seccionActiva && !abierto;
            const n = a.id === 'pedidos' ? contadores.porVerificar : 0;
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => elegir(a.id)}
                aria-current={puesta ? 'page' : undefined}
                className={`relative flex min-h-[3.5rem] flex-col items-center justify-center gap-0.5 text-[11px] ${
                  puesta ? 'font-semibold text-ink' : 'text-neutral-500'
                }`}
              >
                <Icono nombre={a.icono} className="h-6 w-6" />
                {a.label}
                {n > 0 && (
                  <span className="absolute right-1/2 top-1.5 translate-x-5 rounded-full bg-red-600 px-1.5 text-[10px] font-semibold leading-4 text-white">
                    {n}
                  </span>
                )}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setAbierto((v) => !v)}
            aria-expanded={abierto}
            className={`relative flex min-h-[3.5rem] flex-col items-center justify-center gap-0.5 text-[11px] ${
              abierto || !ATAJOS_MOVIL.some((a) => seccionDe(a.id).id === seccionActiva) ? 'font-semibold text-ink' : 'text-neutral-500'
            }`}
          >
            <Icono nombre="mas" className="h-6 w-6" />
            Más
            {urgentesEnMas > 0 && (
              <span className="absolute right-1/2 top-1.5 translate-x-5 rounded-full bg-red-600 px-1.5 text-[10px] font-semibold leading-4 text-white">
                {urgentesEnMas}
              </span>
            )}
          </button>
        </div>
      </nav>

      {abierto && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menú del panel">
          <button type="button" aria-label="Cerrar menú" onClick={() => setAbierto(false)} className="absolute inset-0 bg-black/40" />
          <div className="absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto rounded-t-2xl bg-white px-3 pb-24 pt-3 shadow-2xl">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-neutral-300" />
            <ListaDeSecciones activa={activa} onElegir={elegir} contadores={contadores} />
          </div>
        </div>
      )}
    </>,
    document.body,
  );
}
