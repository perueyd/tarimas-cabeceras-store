import { createContext, useContext, useEffect, useReducer } from 'react';
import { useCatalog } from './CatalogContext.jsx';
import { precioDeLinea } from '../lib/pricing.js';

const CartContext = createContext(null);
const STORAGE_KEY = 'tarimas-cart-v1';

// Los mismos topes que el servidor (priceOrder en api/_pricing.js): hasta 20
// unidades por línea y 20 líneas. Antes el carrito aceptaba 25 y el servidor
// cobraba y anotaba 20 sin decir nada: el cliente esperaba 25 y llegaban 20.
export const MAX_POR_LINEA = 20;
const MAX_LINEAS = 20;
const tope = (n) => Math.min(Math.max(Number(n) || 0, 0), MAX_POR_LINEA);

function loadInitialState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const lista = raw ? JSON.parse(raw) : [];
    // Un carrito guardado antes de los topes también se ajusta.
    return Array.isArray(lista) ? lista.slice(0, MAX_LINEAS).map((i) => ({ ...i, qty: tope(i.qty) })).filter((i) => i.qty > 0) : [];
  } catch {
    return [];
  }
}

// Identifica una línea del carrito. Incluye las opciones elegidas (brazos,
// patas, botones...) para que la MISMA cabecera con y sin brazos sean dos
// líneas distintas y no se sumen como si fueran el mismo producto.
function lineKey(item) {
  const ops = Object.entries(item.opciones || {})
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}:${v}`)
    .join(',');
  return `${item.productId}__${item.sizeId}__${item.colorId}__${item.colorId2 || ''}__${ops}`;
}

function reducer(state, action) {
  switch (action.type) {
    case 'ADD': {
      const key = lineKey(action.item);
      const existing = state.find((i) => lineKey(i) === key);
      if (existing) {
        return state.map((i) =>
          lineKey(i) === key ? { ...i, qty: tope(i.qty + action.item.qty) } : i
        );
      }
      // Como mucho MAX_LINEAS productos distintos: el servidor no cobra más.
      if (state.length >= MAX_LINEAS) return state;
      return [...state, { ...action.item, qty: tope(action.item.qty) }];
    }
    case 'UPDATE_QTY':
      return state
        .map((i) => (lineKey(i) === action.key ? { ...i, qty: tope(action.qty) } : i))
        .filter((i) => i.qty > 0);
    case 'REMOVE':
      return state.filter((i) => lineKey(i) !== action.key);
    case 'CLEAR':
      return [];
    // Devuelve un carrito guardado (al cambiar la forma de pago desde /gracias).
    case 'RESTAURAR':
      return Array.isArray(action.items) ? action.items : state;
    // Vuelve a poner el precio ACTUAL del catálogo en cada línea del carrito.
    case 'REFRESCAR_PRECIOS':
      return state.map((i) => {
        const nuevo = action.precios[lineKey(i)];
        return nuevo == null || nuevo === i.unitPrice ? i : { ...i, unitPrice: nuevo };
      });
    default:
      return state;
  }
}

export function CartProvider({ children }) {
  const [items, dispatch] = useReducer(reducer, undefined, loadInitialState);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  }, [items]);

  // El carrito vive en el navegador y guardaba el precio del día en que se
  // añadió el producto, para siempre. Si el dueño subía un precio, el servidor
  // cobraba el nuevo y el checkout rechazaba la compra por no cuadrar — y
  // recargar no servía de nada, porque el carrito se conserva. El cliente
  // quedaba atrapado sin poder pagar nunca.
  //
  // Aquí se refrescan los precios con los del catálogo en cuanto éste carga.
  const { products, loaded } = useCatalog();
  useEffect(() => {
    if (!loaded || !items.length) return;
    const precios = {};
    let hayCambio = false;
    for (const i of items) {
      const p = products.find((x) => x.id === i.productId);
      if (!p) continue;
      // Precio de hoy CON las opciones elegidas. Antes se intentaba conservar
      // el recargo restando un campo que nadie guardaba, y se perdía entero.
      const nuevo = precioDeLinea(p, i);
      if (nuevo == null) continue;
      precios[lineKey(i)] = nuevo;
      if (nuevo !== i.unitPrice) hayCambio = true;
    }
    if (hayCambio) dispatch({ type: 'REFRESCAR_PRECIOS', precios });
    // También cuando el carrito se RESTAURA (cambiar forma de pago): traía los
    // precios de antes y, si uno había cambiado, el cobro se rechazaba.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, products, items]);

  const addItem = (item) => dispatch({ type: 'ADD', item });
  const updateQty = (item, qty) => dispatch({ type: 'UPDATE_QTY', key: lineKey(item), qty });
  const removeItem = (item) => dispatch({ type: 'REMOVE', key: lineKey(item) });
  const clearCart = () => dispatch({ type: 'CLEAR' });
  const restaurarCarrito = (lista) => dispatch({ type: 'RESTAURAR', items: lista });

  const totalItems = items.reduce((sum, i) => sum + i.qty, 0);
  const totalAmount = items.reduce((sum, i) => sum + i.qty * i.unitPrice, 0);

  return (
    <CartContext.Provider
      value={{ items, addItem, updateQty, removeItem, clearCart, restaurarCarrito, totalItems, totalAmount, lineKey }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart debe usarse dentro de CartProvider');
  return ctx;
}
