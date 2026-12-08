import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import { useCatalog } from '../context/CatalogContext.jsx';
import { hayServicios, textosDeServicios } from '../lib/servicios.js';

// Menú que se abre con los tres puntitos (⋮) y se desliza desde el costado
// (pedido del dueño, 08/12/2026). La barra de arriba solo tiene sitio para
// cuatro cosas en un celular; aquí cabe todo: las categorías, el armador, el
// seguimiento, la garantía, el Libro de Reclamaciones y el contacto. Es el
// mismo en celular y en PC.
export default function MenuLateral() {
  const catalog = useCatalog();
  const { storeConfig, categories = [] } = catalog;
  const [abierto, setAbierto] = useState(false);
  const { pathname, search } = useLocation();
  const botonCerrar = useRef(null);
  const botonAbrir = useRef(null);

  // Al tocar un enlace la página cambia: el menú se cierra solo.
  useEffect(() => {
    setAbierto(false);
  }, [pathname, search]);

  // Abierto: la página de atrás no se desplaza, Escape lo cierra y el foco
  // entra al menú (y vuelve al botón al cerrar) para quien usa teclado.
  useEffect(() => {
    if (!abierto) return undefined;
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    botonCerrar.current?.focus();
    const alTeclear = (e) => {
      if (e.key === 'Escape') setAbierto(false);
    };
    window.addEventListener('keydown', alTeclear);
    const abrir = botonAbrir.current;
    return () => {
      document.body.style.overflow = antes;
      window.removeEventListener('keydown', alTeclear);
      abrir?.focus();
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
        onClick={() => setAbierto(true)}
        aria-label="Abrir menú"
        aria-expanded={abierto}
        aria-controls="menu-lateral"
        className="flex items-center justify-center rounded-lg px-1.5 text-xl leading-none text-neutral-600 transition hover:bg-neutral-100 hover:text-neutral-900"
      >
        ⋮
      </button>

      {/* Siempre en la página, para que se deslice al abrir y al cerrar.
          Va colgado de <body> (createPortal) y no dentro de la barra: la barra
          tiene fondo difuminado (backdrop-blur), y eso hace que lo «fijo» de
          dentro se mida desde la barra; el menú escondido a la derecha
          ensanchaba la página en el celular (390 px → 710 px, 08/12/2026). */}
      {createPortal(
      <div
        className={`fixed inset-0 z-50 overflow-hidden transition ${abierto ? 'visible' : 'invisible'}`}
        aria-hidden={!abierto}
      >
        <div
          className={`absolute inset-0 bg-black/40 transition-opacity ${abierto ? 'opacity-100' : 'opacity-0'}`}
          onClick={() => setAbierto(false)}
        />
        <aside
          id="menu-lateral"
          role="dialog"
          aria-modal="true"
          aria-label="Menú"
          className={`absolute right-0 top-0 flex h-[100dvh] w-[85vw] max-w-xs flex-col bg-white shadow-2xl transition-transform duration-300 ${
            abierto ? 'translate-x-0' : 'translate-x-full'
          }`}
        >
          <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-3">
            <span className="text-sm font-semibold tracking-[0.14em] text-neutral-900">MENÚ</span>
            <button
              ref={botonCerrar}
              type="button"
              onClick={() => setAbierto(false)}
              aria-label="Cerrar menú"
              className="rounded-lg px-2 py-1 text-xl leading-none text-neutral-500 transition hover:bg-neutral-100 hover:text-neutral-900"
            >
              ✕
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto px-2 pb-6 text-sm">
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
