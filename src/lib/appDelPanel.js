import { useEffect } from 'react';

// El panel como «app» en el celular (pedido del dueño, 08/12/2026).
//
// Al abrir /panel se le dice al navegador que esta página se puede guardar
// en la pantalla de inicio con su propio ícono y que se abre a pantalla
// completa, sin la barra del navegador (`public/panel.webmanifest`). Se pone
// SOLO en el panel: la tienda no la ofrece a los clientes, y su `scope`
// impide que la app abra la tienda dentro.
//
// No hay «service worker» a propósito: guardaría copias de la página, y tras
// cada publicación el dueño podría seguir viendo el panel viejo.
const ETIQUETAS = [
  ['link', { rel: 'manifest', href: '/panel.webmanifest' }],
  ['meta', { name: 'apple-mobile-web-app-capable', content: 'yes' }],
  ['meta', { name: 'mobile-web-app-capable', content: 'yes' }],
  ['meta', { name: 'apple-mobile-web-app-title', content: 'Mi panel' }],
];

export function useAppDelPanel() {
  useEffect(() => {
    const puestas = ETIQUETAS.map(([tipo, attrs]) => {
      const el = document.createElement(tipo);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      document.head.appendChild(el);
      return el;
    });
    return () => puestas.forEach((el) => el.remove());
  }, []);
}
