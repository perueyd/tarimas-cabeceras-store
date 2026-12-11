import { useEffect, useState } from 'react';

// Cerrar el menú del celular deslizándolo hacia abajo, como las hojas de las
// apps (pedido del dueño, 11/12/2026).

/** Distancia (px) a partir de la cual soltar cierra el menú. */
export const DISTANCIA_PARA_CERRAR = 90;

/**
 * ¿Soltar aquí cierra? Si bajó lo bastante, o si lo lanzó rápido hacia abajo
 * aunque fuera poco (un gesto corto y decidido también es «cerrar»).
 */
export function debeCerrar(bajado, milisegundos) {
  if (!(bajado > 0)) return false;
  if (bajado >= DISTANCIA_PARA_CERRAR) return true;
  const rapidez = bajado / Math.max(milisegundos, 1); // px por ms
  return bajado >= 30 && rapidez > 0.5;
}

/**
 * Sigue el dedo sobre la hoja. Devuelve cuánto está bajada (px) y si el dedo
 * sigue encima (mientras arrastra, sin animación; al soltar, vuelve suave).
 *
 * Dentro de la lista solo arrastra la hoja si la lista ya está arriba del
 * todo: si no, el dedo está desplazando la lista y eso no se toca.
 *
 * Escucha con `passive: false` para poder frenar el rebote de Safari
 * mientras se arrastra la hoja (con los eventos de React no se puede).
 */
export function useDeslizarParaCerrar(hojaRef, listaRef, activo, alCerrar) {
  const [bajado, setBajado] = useState(0);
  const [arrastrando, setArrastrando] = useState(false);

  useEffect(() => {
    const hoja = hojaRef.current;
    // Solo en el celular: desde 640 px el menú entra por el costado.
    if (!activo || !hoja || window.matchMedia?.('(min-width: 640px)').matches) return undefined;
    let inicio = null;
    let actual = 0;

    const alTocar = (e) => {
      const lista = listaRef.current;
      if (lista?.contains(e.target) && lista.scrollTop > 0) return;
      inicio = { y: e.touches[0].clientY, t: Date.now() };
      actual = 0;
    };
    const alMover = (e) => {
      if (!inicio) return;
      const d = e.touches[0].clientY - inicio.y;
      if (d <= 0) {
        // Hacia arriba: es desplazar la lista, no cerrar.
        if (actual > 0) { actual = 0; setBajado(0); }
        return;
      }
      if (e.cancelable) e.preventDefault();
      actual = d;
      setArrastrando(true);
      setBajado(d);
    };
    const alSoltar = () => {
      if (!inicio) return;
      const cerrar = debeCerrar(actual, Date.now() - inicio.t);
      inicio = null;
      setArrastrando(false);
      if (cerrar) alCerrar();
      else setBajado(0);
    };

    hoja.addEventListener('touchstart', alTocar, { passive: true });
    hoja.addEventListener('touchmove', alMover, { passive: false });
    hoja.addEventListener('touchend', alSoltar);
    hoja.addEventListener('touchcancel', alSoltar);
    return () => {
      hoja.removeEventListener('touchstart', alTocar);
      hoja.removeEventListener('touchmove', alMover);
      hoja.removeEventListener('touchend', alSoltar);
      hoja.removeEventListener('touchcancel', alSoltar);
    };
  }, [hojaRef, listaRef, activo, alCerrar]);

  // Al abrir de nuevo, la hoja empieza en su sitio.
  useEffect(() => {
    if (activo) setBajado(0);
  }, [activo]);

  return { bajado, arrastrando };
}
