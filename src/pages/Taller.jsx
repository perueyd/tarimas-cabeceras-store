import { useEffect, useState } from 'react';
import { useCatalog } from '../context/CatalogContext.jsx';
import { fechaLegible } from '../lib/camposCheckout.js';
import { useMeta } from '../lib/meta.js';

// «Pedidos por hacer» (/taller?k=…), pedido del dueño 06/12/2026: los
// pendientes sin escribir la clave del panel, solo con lo necesario para
// fabricar y entregar. Los datos los arma api/_rutas/taller.js con una lista
// cerrada de campos: aquí no puede llegar nada personal.

const ordenDeEntrega = (p) => (String(p.entrega).match(/\d{4}-\d{2}-\d{2}/)?.[0] || '9999') + p.fecha;

export default function Taller() {
  useMeta({ titulo: 'Pedidos por hacer', descripcion: 'Lista interna del taller.' });
  const { getSizeById, getColorById } = useCatalog();
  const [pendientes, setPendientes] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    // La clave va tras el «#» (el navegador no la envía a ningún servidor). Un
    // enlace antiguo con «?k=» se pasa a «#k=» sin recargar, para que lo que se
    // guarde en la pantalla de inicio sea ya el enlace seguro.
    const antigua = new URLSearchParams(window.location.search).get('k');
    if (antigua) window.history.replaceState(null, '', `/taller#k=${antigua}`);
    const k = antigua || new URLSearchParams(window.location.hash.slice(1)).get('k');
    if (!k) {
      setError('Falta el enlace privado. Ábrelo desde el enlace que te pasaron.');
      return;
    }
    fetch('/api/taller', { headers: { 'X-Clave-Taller': k } })
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => (ok ? setPendientes(d.pendientes) : setError(d?.error || 'No se pudo cargar.')))
      .catch(() => setError('No se pudo cargar. Revisa tu conexión.'));
  }, []);

  const lista = (pendientes || []).slice().sort((a, b) => ordenDeEntrega(a).localeCompare(ordenDeEntrega(b)));

  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Pedidos por hacer</h1>
      {error && <p className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {pendientes && (
        <p className="mt-1 text-sm text-neutral-500">
          {lista.length === 0 ? 'No hay pedidos pendientes. 🎉' : `${lista.length} pendiente(s), ordenados por fecha de entrega.`}
        </p>
      )}
      <div className="mt-6 space-y-3">
        {lista.map((p, n) => {
          const [fechaEntrega, ...resto] = String(p.entrega).split('·').map((x) => x.trim());
          const fechaBonita = /^\d{4}-\d{2}-\d{2}$/.test(fechaEntrega)
            ? fechaLegible(fechaEntrega).replace(/^./, (c) => c.toUpperCase())
            : fechaEntrega;
          return (
            <div key={n} className="rounded-xl border border-neutral-200 bg-white p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">📅 {fechaBonita || 'Fecha por coordinar'}</p>
                  {resto.length > 0 && <p className="text-sm text-neutral-500">{resto.join(' · ')}</p>}
                  <p className="mt-1 text-sm">📍 {p.distrito || 'Distrito por confirmar'}</p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    p.estado === 'Pagado' ? 'bg-green-50 text-green-700' : 'bg-amber-50 text-amber-700'
                  }`}
                >
                  {p.estado}
                </span>
              </div>
              <ul className="mt-3 space-y-2 border-t border-neutral-100 pt-3 text-sm">
                {p.items.map((i, k) => (
                  <li key={k}>
                    <span className="font-medium">
                      {i.qty} × {i.productName}
                    </span>
                    <span className="text-neutral-600">
                      {' — '}
                      {getSizeById(i.sizeId)?.label || i.sizeId}
                      {i.colorId && ` · ${getColorById(i.colorId)?.label || i.colorId}`}
                      {i.colorId2 && ` + ${getColorById(i.colorId2)?.label || i.colorId2}`}
                    </span>
                    {i.opciones?.length > 0 && (
                      <span className="block text-xs text-neutral-500">{i.opciones.map((x) => `${x.label}: ${x.valor}`).join(' · ')}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </main>
  );
}
