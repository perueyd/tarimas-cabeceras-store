import { Link, useLocation } from 'react-router-dom';
import { useCart } from '../context/CartContext.jsx';
import { botonActivo } from '../lib/barraInferior.js';
import MenuLateral from './MenuLateral.jsx';

// Barra fija abajo, SOLO en el celular (src/lib/barraInferior.js dice en qué
// páginas). Cinco botones al alcance del pulgar; «Menú» abre el resto
// subiendo desde abajo (MenuLateral).

const trazo = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' };
const ICONOS = {
  inicio: <path {...trazo} d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />,
  tienda: <path {...trazo} d="M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2" />,
  carrito: <path {...trazo} d="M3 4h2l2.4 11h10.8L20 8H6.2M9.5 20a1 1 0 1 0 0-.01M17 20a1 1 0 1 0 0-.01" />,
  rastrear: <path {...trazo} d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5zM3 7.5 12 12l9-4.5M12 12v9" />,
};

export function IconoBarra({ nombre }) {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true">
      {ICONOS[nombre]}
    </svg>
  );
}

export const claseBoton = (activo) =>
  `flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
    activo ? 'text-neutral-900' : 'text-neutral-500'
  }`;

export default function BarraInferior() {
  const { totalItems } = useCart();
  const activo = botonActivo(useLocation().pathname);
  const botones = [
    ['inicio', '/', 'Inicio'],
    ['tienda', '/tienda', 'Tienda'],
    ['carrito', '/carrito', 'Carrito'],
    ['rastrear', '/seguimiento', 'Rastrear'],
  ];
  return (
    <nav
      aria-label="Menú principal"
      className="fixed inset-x-0 bottom-0 z-30 flex h-16 border-t border-neutral-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden"
    >
      {botones.map(([id, to, texto]) => (
        <Link key={id} to={to} className={claseBoton(activo === id)} aria-current={activo === id ? 'page' : undefined}>
          <span className="relative">
            <IconoBarra nombre={id} />
            {id === 'carrito' && totalItems > 0 && (
              <span className="absolute -right-2.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-neutral-900 px-1 text-[10px] font-semibold text-white">
                {totalItems}
              </span>
            )}
          </span>
          {texto}
        </Link>
      ))}
      <MenuLateral enBarra />
    </nav>
  );
}
