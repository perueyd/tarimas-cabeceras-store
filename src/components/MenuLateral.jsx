import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import { useCatalog } from '../context/CatalogContext.jsx';
import { hayServicios, textosDeServicios } from '../lib/servicios.js';
import { useDeslizarParaCerrar } from '../lib/deslizarParaCerrar.js';
import { abrirAsistente } from '../lib/abrirAsistente.js';
import { NOMBRE_ASISTENTE } from '../data/sitio.js';

// Menú que se abre con los tres puntitos (⋮) y se desliza desde el costado
// (pedido del dueño, 08/12/2026). La barra de arriba solo tiene sitio para
// cuatro cosas en un celular; aquí cabe todo: las categorías, el armador, el
// seguimiento, la garantía, el Libro de Reclamaciones y el contacto. Es el
// mismo en celular y en PC.
//
// En el celular sube desde ABAJO, cerca del pulgar, y se abre con el botón
// «Menú» de la barra inferior (`enBarra`, src/components/BarraInferior.jsx);
// en la PC entra por la derecha (pedido del dueño, 10/12/2026).
export default function MenuLateral({ enBarra = false }) {
  const catalog = useCatalog();
  const { storeConfig, categories = [] } = catalog;
  // 'cerrado' (no está en la página), 'abierto' o 'cerrando' (saliendo).
  const [fase, setFase] = useState('cerrado');
  const abierto = fase === 'abierto';
  const cerrar = useCallback(() => setFase((f) => (f === 'abierto' ? 'cerrando' : f)), []);
  const { pathname, search } = useLocation();
  const botonCerrar = useRef(null);
  const botonAbrir = useRef(null);
  const idMenu = useId();
  const hoja = useRef(null);
  const lista = useRef(null);
  // En el celular, deslizar la hoja hacia abajo la cierra.
  const { bajado, arrastrando } = useDeslizarParaCerrar(hoja, lista, abierto, cerrar);

  // Al tocar un enlace la página cambia: el menú se cierra solo.
  useEffect(() => {
    setFase((f) => (f === 'abierto' ? 'cerrando' : f));
  }, [pathname, search]);

  // Al terminar de salir se quita de la página. Con temporizador y no con
  // «animationend»: quien tiene activado «reducir movimiento» no ve la
  // animación y ese aviso no llegaría nunca.
  useEffect(() => {
    if (fase !== 'cerrando') return undefined;
    const t = setTimeout(() => setFase('cerrado'), 280);
    return () => clearTimeout(t);
  }, [fase]);

  // Abierto: la página de atrás no se desplaza, Escape lo cierra y el foco
  // entra al menú (y vuelve al botón al cerrar) para quien usa teclado.
  //
  // En el iPhone `overflow: hidden` en <body> NO basta: Safari seguía
  // desplazando la página por detrás y arrastraba el menú fuera de su sitio
  // (lo vio el dueño, 10/12/2026: el menú arriba y la tienda debajo, sin el
  // fondo oscuro). Por eso la página se «congela» en su posición
  // (position: fixed) y al cerrar vuelve exactamente adonde estaba.
  useEffect(() => {
    if (!abierto) return undefined;
    const b = document.body.style;
    const antes = { position: b.position, top: b.top, left: b.left, right: b.right, overflow: b.overflow };
    const y = window.scrollY;
    const ruta = window.location.pathname + window.location.search;
    Object.assign(b, { position: 'fixed', top: `-${y}px`, left: '0', right: '0', overflow: 'hidden' });
    botonCerrar.current?.focus({ preventScroll: true });
    const alTeclear = (e) => {
      if (e.key === 'Escape') setFase('cerrando');
    };
    window.addEventListener('keydown', alTeclear);
    const abrir = botonAbrir.current;
    return () => {
      Object.assign(b, antes);
      // Cerrado sin cambiar de página: vuelve al mismo punto. Si tocó un
      // enlace, la página nueva empieza arriba (como hace ScrollToTop).
      window.scrollTo(0, window.location.pathname + window.location.search === ruta ? y : 0);
      window.removeEventListener('keydown', alTeclear);
      abrir?.focus({ preventScroll: true });
    };
  }, [abierto]);

  const activas = categories.filter((c) => c.active);
  const { enVivo, anunciado } = catalog.live || {};
  const whatsapp = String(storeConfig.whatsapp || '').replace(/\D/g, '');

  const enlace = 'block rounded-lg px-3 py-2.5 text-neutral-700 transition hover:bg-neutral-100 hover:text-neutral-900';
  const titulo = 'px-3 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-400';

  return (
    <>
      <button
        ref={botonAbrir}
        type="button"
        onClick={() => setFase('abierto')}
        aria-label="Abrir menú"
        aria-expanded={abierto}
        aria-controls={idMenu}
        className={
          enBarra
            ? 'flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-neutral-500'
            : 'flex items-center justify-center rounded-lg px-1.5 text-xl leading-none text-neutral-600 transition hover:bg-neutral-100 hover:text-neutral-900'
        }
      >
        {enBarra ? (
          <>
            <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true">
              <path d="M4 7h16M4 12h16M4 17h16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
            Menú
          </>
        ) : (
          '⋮'
        )}
      </button>

      {/* Va colgado de <body> (createPortal) y no dentro de la barra: la barra
          tiene fondo difuminado (backdrop-blur), y eso hace que lo «fijo» de
          dentro se mida desde la barra.

          Solo está en la página mientras se ve, y entra con una animación de
          principio a fin fijos (menu-entra / menu-sale en index.css). Antes
          vivía siempre escondido a la derecha y se movía con una transición:
          en el iPhone (Safari) entraba desde la IZQUIERDA y se iba a la
          derecha (lo vio el dueño, 10/12/2026). Con la animación el punto de
          partida no lo adivina el navegador. */}
      {fase !== 'cerrado' && createPortal(
      <div className="fixed inset-0 z-50 overflow-hidden">
        <div
          className={`absolute inset-0 touch-none bg-black/25 ${abierto ? 'fondo-entra' : 'fondo-sale'}`}
          onClick={cerrar}
        />
        <aside
          ref={hoja}
          id={idMenu}
          role="dialog"
          aria-modal="true"
          aria-label="Menú"
          // Vidrio esmerilado, como los menús del iPhone (pedido del dueño,
          // 10/12/2026): blanco medio transparente que difumina lo de atrás.
          // No del todo transparente: el texto quedaría sobre las fotos y no
          // se leería. Sin difuminado (navegadores viejos) queda casi blanco.
          // Celular: hoja que sube desde abajo, con esquinas redondeadas.
          // Desde 640 px: panel a la derecha, de arriba abajo.
          className={`absolute inset-x-0 bottom-0 flex max-h-[85dvh] flex-col rounded-t-2xl bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-2xl sm:inset-x-auto sm:right-0 sm:top-0 sm:max-h-none sm:w-[85vw] sm:max-w-xs sm:rounded-none supports-[backdrop-filter]:bg-white/80 supports-[backdrop-filter]:backdrop-blur-2xl supports-[backdrop-filter]:backdrop-saturate-150 ${
            abierto ? 'menu-entra' : 'menu-sale'
          }`}
          // Sigue al dedo con `translate` y no con `transform`: la animación
          // de entrada usa `transform` y, al quedarse fija, taparía este.
          style={bajado ? { translate: `0 ${bajado}px`, transition: arrastrando ? 'none' : 'translate 200ms ease-out' } : undefined}
        >
          {/* Asa: dice que la hoja se puede bajar con el dedo. Solo en el celular. */}
          <div className="flex justify-center pt-2 sm:hidden" aria-hidden="true">
            <span className="h-1 w-10 rounded-full bg-neutral-900/20" />
          </div>
          <div className="flex items-center justify-between border-b border-neutral-900/10 px-4 py-3">
            <span className="text-sm font-semibold tracking-[0.14em] text-neutral-900">MENÚ</span>
            <button
              ref={botonCerrar}
              type="button"
              onClick={cerrar}
              aria-label="Cerrar menú"
              className="rounded-lg px-2 py-1 text-xl leading-none text-neutral-500 transition hover:bg-neutral-100 hover:text-neutral-900"
            >
              ✕
            </button>
          </div>

          <nav ref={lista} className="flex-1 overflow-y-auto overscroll-contain px-2 pb-6 text-sm">
            <p className={titulo}>Comprar</p>
            <Link to="/tienda" className={enlace}>Toda la tienda</Link>
            {activas.map((c) => (
              <Link key={c.id} to={`/tienda?categoria=${encodeURIComponent(c.id)}`} className={enlace}>
                {c.label}
              </Link>
            ))}
            <Link to="/arma-tu-dormitorio" className={enlace}>Arma tu dormitorio</Link>
            {hayServicios(catalog) && (
              <Link to="/servicios" className={enlace}>{textosDeServicios(storeConfig).menu}</Link>
            )}
            {(enVivo || anunciado) && (
              <Link to="/live" className={enlace}>{enVivo ? '🔴 En vivo ahora' : 'Live'}</Link>
            )}

            <p className={titulo}>Mi pedido</p>
            <Link to="/carrito" className={enlace}>Carrito</Link>
            <Link to="/seguimiento" className={enlace}>Rastrear mi pedido</Link>
            <Link to="/garantia" className={enlace}>Mi garantía</Link>

            <p className={titulo}>Ayuda</p>
            {/* El chat ya no flota sobre la página: se abre desde aquí. */}
            <button
              type="button"
              onClick={() => { cerrar(); abrirAsistente(); }}
              className={`${enlace} w-full text-left`}
            >
              💬 {NOMBRE_ASISTENTE} <span className="text-neutral-400">· responde al instante</span>
            </button>
            {whatsapp && (
              <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer" className={enlace}>
                Escríbenos por WhatsApp
              </a>
            )}
            <Link to="/cambios-y-devoluciones" className={enlace}>Cambios y devoluciones</Link>
            <Link to="/libro-de-reclamaciones" className={enlace}>Libro de Reclamaciones</Link>
          </nav>
        </aside>
      </div>,
      document.body,
      )}
    </>
  );
}
