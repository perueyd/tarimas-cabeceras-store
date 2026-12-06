import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useCatalog } from '../context/CatalogContext.jsx';
import { fechaLegible } from '../lib/camposCheckout.js';
import { garantiaDeItem } from '../lib/garantia.js';
import { diaLima } from '../lib/lima.js';
import { useMeta } from '../lib/meta.js';

// «Mi garantía» (pedido del dueño, 06/12/2026): con el código del pedido, el
// cliente ve la garantía de cada producto, desde cuándo y hasta cuándo vale, y
// la pide por WhatsApp con un toque. Usa el MISMO seguimiento público que
// «Rastrear» (/api/orders?code=), que nunca devuelve datos personales.

const fecha = (iso) => fechaLegible(iso).replace(/^[^,]*,\s*/, '') + ` de ${iso.slice(0, 4)}`;

const ESTADOS = {
  vigente: { etiqueta: 'Vigente', clase: 'bg-green-50 text-green-700 border-green-200' },
  vencida: { etiqueta: 'Vencida', clase: 'bg-neutral-100 text-neutral-600 border-neutral-200' },
  'por-entregar': { etiqueta: 'Empieza al recibirlo', clase: 'bg-sky-50 text-sky-700 border-sky-200' },
  legal: { etiqueta: 'Garantía legal', clase: 'bg-green-50 text-green-700 border-green-200' },
  cancelado: { etiqueta: 'Pedido cancelado', clase: 'bg-red-50 text-red-700 border-red-200' },
};

export default function Garantia() {
  useMeta({ titulo: 'Mi garantía', descripcion: 'Consulta la garantía de tu mueble con el código de tu pedido.' });
  const { storeConfig, getProductById, products } = useCatalog();
  const [params] = useSearchParams();
  const [code, setCode] = useState(params.get('codigo') || '');
  const [pedido, setPedido] = useState(null);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);

  async function buscar(codigo) {
    const c = (codigo ?? code).trim().toUpperCase();
    if (!c) return;
    setCargando(true);
    setError('');
    setPedido(null);
    try {
      const res = await fetch(`/api/orders?code=${encodeURIComponent(c)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'No encontramos ese pedido.');
      setPedido(data.order);
    } catch (err) {
      setError(err.message);
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    if (params.get('codigo')) buscar(params.get('codigo'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const whatsapp = String(storeConfig.contacto?.whatsapp || storeConfig.whatsapp || '').replace(/\D/g, '');
  const hoy = diaLima();
  // Pedidos antiguos no guardaban el id del producto: se busca por el nombre.
  const productoDe = (item) =>
    (item.productId && getProductById(item.productId)) || products.find((p) => p.name === item.productName);

  return (
    <main className="mx-auto max-w-lg px-4 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">Mi garantía</h1>
      <p className="mt-2 text-sm text-neutral-500">
        Ingresa el código de tu pedido (ej. <span className="font-mono">CA-XXXXXXXX</span>). Lo tienes en tu
        constancia y en el mensaje de confirmación.
      </p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          buscar();
        }}
        className="mt-6 flex gap-2"
      >
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="CA-XXXXXXXX"
          className="flex-1 rounded-lg border border-neutral-300 px-3 py-2 font-mono text-sm uppercase outline-none focus:border-ink"
        />
        <button className="rounded-lg bg-ink px-5 py-2 text-sm font-medium text-white hover:bg-neutral-800">
          {cargando ? 'Buscando...' : 'Ver garantía'}
        </button>
      </form>

      {error && <p className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      {pedido && (
        <div className="mt-8 space-y-4">
          <p className="text-sm text-neutral-500">
            Pedido <span className="font-mono font-medium text-neutral-800">{pedido.code}</span>
          </p>
          {(pedido.items || []).map((item, n) => {
            const producto = productoDe(item);
            const g = garantiaDeItem(pedido, producto?.specs?.['Garantía'], hoy);
            const e = ESTADOS[g.estado];
            const mensaje = `Hola, quiero solicitar la garantía de mi pedido ${pedido.code}: ${item.productName}. Les cuento qué pasó: `;
            return (
              <div key={n} className="rounded-xl border border-neutral-200 bg-white p-5">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-medium">{item.productName}</p>
                  <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium ${e.clase}`}>{e.etiqueta}</span>
                </div>
                <div className="mt-3 space-y-1 text-sm text-neutral-600">
                  {g.texto && <p>Garantía: <strong className="text-neutral-800">{g.texto}</strong> contra defectos de fabricación.</p>}
                  {g.estado === 'legal' && <p>Garantía legal contra defectos de fabricación, desde la entrega.</p>}
                  {g.inicio && <p>Desde: {fecha(g.inicio)} (día de la entrega)</p>}
                  {g.hasta && <p>Hasta: <strong className="text-neutral-800">{fecha(g.hasta)}</strong></p>}
                  {g.estado === 'por-entregar' && <p>Tu garantía empieza a contar el día que recibas tu pedido.</p>}
                </div>
                {whatsapp && ['vigente', 'legal'].includes(g.estado) && (
                  <a
                    href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(mensaje)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-4 inline-flex rounded-lg bg-[#25D366] px-4 py-2 text-sm font-medium text-white"
                  >
                    Solicitar garantía por WhatsApp
                  </a>
                )}
              </div>
            );
          })}

          <div className="rounded-xl bg-neutral-50 p-5 text-sm text-neutral-600">
            <p className="font-medium text-neutral-800">Qué cubre y qué no</p>
            <p className="mt-2">
              Cubre los defectos de fabricación: estructura, costuras, tapizado o piezas que fallen con un uso normal.
              No cubre el desgaste normal, los daños por mal uso, humedad, exceso de peso o arreglos hechos por terceros.
            </p>
            <p className="mt-2">
              Al pedirla, envíanos fotos del problema. Lo revisamos y lo reparamos, lo cambiamos o te devolvemos el
              dinero, sin costo para ti. Más detalle en los{' '}
              <Link to="/terminos-condiciones" className="underline">Términos y condiciones</Link>.
            </p>
          </div>
        </div>
      )}
    </main>
  );
}
