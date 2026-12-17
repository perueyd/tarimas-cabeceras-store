import { useEffect, useState } from 'react';
import { useCatalog } from '../context/CatalogContext.jsx';
import { anuncioParaMostrar } from '../lib/anuncio.js';

// Cinta fina arriba de la tienda con los mensajes de la franja de anuncio
// (src/lib/anuncio.js). Con varios mensajes, va cambiando cada 4 segundos;
// quien pidió menos movimiento en su teléfono ve solo el primero, quieto.
export default function FranjaAnuncio() {
  const { storeConfig } = useCatalog();
  const anuncio = anuncioParaMostrar(storeConfig);
  const total = anuncio?.mensajes.length || 0;
  const [i, setI] = useState(0);

  useEffect(() => {
    if (total < 2) return undefined;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const t = setInterval(() => setI((n) => (n + 1) % total), 4000);
    return () => clearInterval(t);
  }, [total]);

  if (!anuncio) return null;
  const texto = anuncio.mensajes[i % total];

  // Toda la cinta es el enlace (más fácil de tocar). Su alto va fijado con una
  // clase: en el celular los enlaces llevan 44 px mínimo (src/index.css) y
  // la cinta quedaba demasiado gruesa.
  const clases =
    'flex h-9 min-h-0 w-full items-center justify-center overflow-hidden whitespace-nowrap bg-ink px-4 text-center text-xs font-medium text-white sm:text-[13px]';
  const contenido = (
    <span key={texto} className="franja-entra truncate" aria-live="off">
      {texto}
      {/* En el celular no cabe: ahí toda la cinta ya es el botón. */}
      {anuncio.enlace && <span className="ml-2 underline underline-offset-2 opacity-80 max-sm:hidden">Escríbenos</span>}
    </span>
  );

  return anuncio.enlace ? (
    <a href={anuncio.enlace} target="_blank" rel="noreferrer" className={clases} aria-label={`${texto}. Escríbenos por WhatsApp`}>
      {contenido}
    </a>
  ) : (
    <div className={clases}>{contenido}</div>
  );
}
