// Pasar las fotos con el dedo (pedido del dueño, 20/12/2026): en la tarjeta
// del catálogo y en la ficha del producto. En la computadora, flechas.

import { useRef } from 'react';

/** Píxeles de recorrido para que cuente como deslizar y no como toque. */
export const DISTANCIA_MINIMA = 40;

/**
 * Qué foto toca después de un gesto: +1 (dedo hacia la izquierda, siguiente),
 * -1 (hacia la derecha, anterior) o 0. Si el dedo fue más hacia arriba o
 * abajo, es que estaba bajando la página: no se cambia de foto.
 */
export function pasoDelGesto(dx, dy) {
  if (Math.abs(dx) < DISTANCIA_MINIMA) return 0;
  if (Math.abs(dx) < Math.abs(dy) * 1.5) return 0;
  return dx < 0 ? 1 : -1;
}

/** La foto que sigue, dando la vuelta al llegar al final. */
export function siguienteIndice(actual, paso, total) {
  if (!total) return 0;
  return (((actual + paso) % total) + total) % total;
}

/**
 * Manejadores para el elemento que se desliza. `alPasar(paso)` recibe +1 o
 * -1. El clic que llega justo después de deslizar se anula: si no, en la
 * tarjeta se abría el producto y en la ficha se abría la foto en grande.
 */
export function useDeslizarFotos(alPasar) {
  const inicio = useRef(null);
  const recienDeslizo = useRef(false);
  return {
    onTouchStart(e) {
      const t = e.touches[0];
      inicio.current = { x: t.clientX, y: t.clientY };
      recienDeslizo.current = false;
    },
    onTouchEnd(e) {
      if (!inicio.current) return;
      const t = e.changedTouches[0];
      const paso = pasoDelGesto(t.clientX - inicio.current.x, t.clientY - inicio.current.y);
      inicio.current = null;
      if (paso) {
        recienDeslizo.current = true;
        alPasar(paso);
      }
    },
    onClickCapture(e) {
      if (recienDeslizo.current) {
        recienDeslizo.current = false;
        e.preventDefault();
        e.stopPropagation();
      }
    },
  };
}
