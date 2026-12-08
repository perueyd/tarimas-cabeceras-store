import { useState } from 'react';
import { enlaceDeCotizacion, mensajeDeCotizacion, revisarMedidas } from '../lib/cotizar.js';

// «Cotizar mi medida»: el cliente escribe ancho, alto y fondo, y se abre
// WhatsApp con el mensaje ya escrito (modelo, medidas, color, detalle y el
// enlace de la ficha). La tienda no calcula ni promete un precio aquí: lo da
// el dueño al responder (ver src/lib/cotizar.js).
export default function CotizarMedida({ producto, color, whatsapp, abierto = true }) {
  const [medidas, setMedidas] = useState({ ancho: '', alto: '', fondo: '', nota: '' });
  const [error, setError] = useState('');

  const set = (campo) => (e) => {
    setMedidas((m) => ({ ...m, [campo]: e.target.value }));
    setError('');
  };

  function enviar(e) {
    e.preventDefault();
    const problema = revisarMedidas(medidas);
    if (problema) {
      setError(problema);
      return;
    }
    const mensaje = mensajeDeCotizacion({
      producto,
      color,
      ...medidas,
      enlace: typeof window !== 'undefined' ? window.location.origin + window.location.pathname : '',
    });
    window.open(enlaceDeCotizacion(whatsapp, mensaje), '_blank', 'noopener');
  }

  const campo = 'w-full rounded-lg border border-neutral-300 px-3 py-2 outline-none focus:border-ink';

  const formulario = (
    <form onSubmit={enviar} className="mt-3" noValidate>
      <div className="grid grid-cols-3 gap-2">
        {[['ancho', 'Ancho'], ['alto', 'Alto'], ['fondo', 'Fondo']].map(([id, nombre]) => (
          <label key={id} className="text-sm">
            <span className="mb-1 block text-neutral-700">
              {nombre} <span className="text-neutral-400">(cm{id === 'fondo' ? ', opcional' : ''})</span>
            </span>
            <input inputMode="decimal" value={medidas[id]} onChange={set(id)} placeholder={id === 'ancho' ? '180' : id === 'alto' ? '200' : '60'} className={campo} />
          </label>
        ))}
      </div>
      <label className="mt-3 block text-sm">
        <span className="mb-1 block text-neutral-700">Detalle <span className="text-neutral-400">(opcional)</span></span>
        <textarea
          value={medidas.nota}
          onChange={set('nota')}
          maxLength={300}
          rows={2}
          placeholder="Ej.: con 3 cajones y puertas corredizas"
          className={campo}
        />
      </label>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      <button type="submit" className="mt-3 w-full rounded-lg bg-ink px-6 py-3 text-sm font-medium text-white transition hover:bg-neutral-800">
        💬 Cotizar mi medida por WhatsApp
      </button>
      <p className="mt-2 text-xs text-neutral-500">
        Te respondemos con el precio y el plazo de fabricación. Nada se cobra hasta que confirmes.
      </p>
    </form>
  );

  if (abierto) {
    return (
      <section id="cotizar" className="mt-6 rounded-xl border border-neutral-200 p-4">
        <h2 className="text-base font-semibold">Hecho a tu medida</h2>
        <p className="mt-1 text-sm text-neutral-600">Dinos las medidas de tu espacio y te cotizamos.</p>
        {formulario}
      </section>
    );
  }

  // Con medidas fijas para comprar ya, la cotización va plegada debajo.
  return (
    <details id="cotizar" className="group mt-4 rounded-lg border border-neutral-200 px-4 py-3 text-sm">
      <summary className="cursor-pointer list-none font-medium text-neutral-700">
        📐 ¿Necesitas otra medida? <span className="underline">Cotízala aquí</span>
      </summary>
      {formulario}
    </details>
  );
}
