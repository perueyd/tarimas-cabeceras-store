import { useState } from 'react';
import { UploadButton } from './editor/comunes.jsx';
import { aceptaContraEntrega, metodosActivos, textosQueMencionanTarjeta } from '../lib/metodosPago.js';

// Qué productos se pueden pagar al recibir (pedido del dueño, 18/12/2026).
// Cada casilla guarda al momento, como la pestaña Stock. Ninguno viene
// marcado: se activan uno por uno (ver aceptaContraEntrega).
function ProductosContraEntrega({ catalog, api, flash }) {
  const productos = (catalog.products || []).filter((p) => !p.esServicio);
  const [marcados, setMarcados] = useState(() => new Set(productos.filter(aceptaContraEntrega).map((p) => p.id)));
  const [guardando, setGuardando] = useState(false);

  async function cambiar(lista, si) {
    setGuardando(true);
    try {
      for (const p of lista) await api('POST', 'product', { ...p, contraEntrega: si });
      setMarcados((prev) => {
        const nuevo = new Set(prev);
        for (const p of lista) (si ? nuevo.add(p.id) : nuevo.delete(p.id));
        return nuevo;
      });
      flash(lista.length === 1
        ? `«${lista[0].name}» ${si ? 'ya acepta' : 'ya no acepta'} pago contra entrega.`
        : `${lista.length} productos ${si ? 'aceptan' : 'ya no aceptan'} pago contra entrega.`);
    } catch (err) {
      alert(err.message);
    } finally {
      setGuardando(false);
    }
  }

  const visibles = productos.filter((p) => !p.oculto);
  return (
    <div className="mt-4 max-w-xl">
      <p className="text-sm font-medium text-neutral-700">¿Qué productos aceptan pago contra entrega?</p>
      <p className="mt-1 text-xs text-neutral-500">
        Marca solo los que quieras cobrar al recibir. Si el carrito lleva uno sin marcar, el cliente no verá esta
        opción. Se guarda al momento. {marcados.size === 0 && <strong>Ahora ninguno lo acepta.</strong>}
      </p>
      <div className="mt-2 flex gap-2 text-xs">
        <button type="button" disabled={guardando} onClick={() => cambiar(visibles.filter((p) => !marcados.has(p.id)), true)} className="rounded-lg border border-neutral-300 px-3 py-1.5 disabled:opacity-50">
          Marcar todos
        </button>
        <button type="button" disabled={guardando} onClick={() => cambiar(productos.filter((p) => marcados.has(p.id)), false)} className="rounded-lg border border-neutral-300 px-3 py-1.5 disabled:opacity-50">
          Quitar todos
        </button>
      </div>
      <ul className="mt-2 divide-y divide-neutral-100 rounded-xl border border-neutral-200">
        {productos.map((p) => (
          <li key={p.id}>
            <label className="flex cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-sm">
              <span className="min-w-0 truncate">
                {p.name}
                {p.oculto && <span className="ml-2 text-xs text-neutral-400">(oculto)</span>}
              </span>
              <input type="checkbox" className="h-5 w-5 shrink-0" checked={marcados.has(p.id)} disabled={guardando} onChange={(e) => cambiar([p], e.target.checked)} />
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Número, titular y QR de una billetera (Yape o Plin).
function Billetera({ nombre, campo, data, setData, adminKey }) {
  const qr = data[`${campo}Qr`];
  return (
    <section>
      <h3 className="mb-4 text-lg font-semibold">{nombre} directo</h3>
      <div className="space-y-3">
        <label className="block">
          <span className="text-sm font-medium text-neutral-700">Número de {nombre}</span>
          <input
            type="text"
            value={data[campo]}
            onChange={(e) => setData({ ...data, [campo]: e.target.value })}
            placeholder="951 278 010"
            className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
          />
        </label>
        <label className="block">
          <span className="text-sm font-medium text-neutral-700">Titular de la cuenta</span>
          <input
            type="text"
            value={data[`${campo}Titular`]}
            onChange={(e) => setData({ ...data, [`${campo}Titular`]: e.target.value })}
            placeholder="Nombre tal como le sale al cliente al yapear"
            className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
          />
        </label>
        <div>
          <span className="text-sm font-medium text-neutral-700">Código QR (opcional)</span>
          <p className="text-xs text-neutral-500">
            En la app de {nombre}: «Mi QR» → descárgalo y súbelo aquí. El cliente lo escanea desde el checkout.
          </p>
          <div className="mt-2 flex items-center gap-3">
            {qr && <img src={qr} alt={`QR de ${nombre}`} className="h-24 w-24 rounded-lg border border-neutral-200 object-contain" />}
            <UploadButton adminKey={adminKey} label={qr ? 'Cambiar QR' : '📷 Subir QR'} onUploaded={(url) => setData({ ...data, [`${campo}Qr`]: url })} />
            {qr && (
              <button onClick={() => setData({ ...data, [`${campo}Qr`]: '' })} className="text-xs text-red-600 hover:underline">
                Quitar
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

export default function PagosTab({ catalog, api, flash, adminKey }) {
  const cfg = catalog.storeConfig || {};
  const [data, setData] = useState({
    yape: cfg.yape || '',
    yapeTitular: cfg.yapeTitular || '',
    yapeQr: cfg.yapeQr || '',
    // Plin suele ir al mismo celular que Yape: si no se configuró aparte, se
    // parte de los datos de Yape.
    // «??» y no «||»: un Plin vaciado a propósito no vuelve a llenarse con el
    // número de Yape (solo se copia si nunca se configuró).
    plin: cfg.plin ?? cfg.yape ?? '',
    plinTitular: cfg.plinTitular ?? cfg.yapeTitular ?? '',
    plinQr: cfg.plinQr || '',
    paymentMethods: metodosActivos(cfg.paymentMethods),
    adelantoPorcentaje: cfg.adelantoPorcentaje ?? 50,
    // Por defecto visible, para no cambiar el comportamiento de quien ya lo usa.
    mostrarCupon: cfg.mostrarCupon !== false,
  });
  const [saving, setSaving] = useState(false);
  const textosConTarjeta = textosQueMencionanTarjeta(cfg);

  async function guardar() {
    const pm = data.paymentMethods;
    if (!pm.culqi && !pm.yape && !pm.plin && !pm.transferencia && !pm.contraEntrega && !pm.linkPago) {
      alert('Deja al menos un método de pago activo — si los apagas todos, nadie podrá pagar.');
      return;
    }
    setSaving(true);
    try {
      await api('POST', 'config', { ...data });
      flash('Configuración de pagos actualizada.');
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-neutral-200 bg-white p-4">
        <h3 className="mb-1 text-lg font-semibold">Campo de código de descuento</h3>
        <p className="mb-3 text-sm text-neutral-500">
          Es el recuadro «¿Tienes un código de descuento?» del checkout.
        </p>
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            checked={data.mostrarCupon}
            onChange={(e) => setData({ ...data, mostrarCupon: e.target.checked })}
            className="mt-0.5 h-4 w-4"
          />
          <span>
            Mostrarlo en el checkout
            <span className="mt-0.5 block text-xs text-neutral-500">
              Si aún no repartes cupones, conviene ocultarlo: ver ese campo hace que el cliente se
              vaya a buscar un código a Google y muchos no vuelven.
            </span>
          </span>
        </label>
      </section>

      <Billetera nombre="Yape" campo="yape" data={data} setData={setData} adminKey={adminKey} />
      <Billetera nombre="Plin" campo="plin" data={data} setData={setData} adminKey={adminKey} />

      <section>
        <h3 className="mb-4 text-lg font-semibold">Métodos de pago habilitados</h3>
        <div className="space-y-2">
          {[
            ['culqi', 'Culqi en la web: Cuotéalo BCP (desde S/ 100) — se confirma solo'],
            ['yape', 'Yape directo (QR o número) — lo confirmas tú'],
            ['plin', 'Plin directo (QR o número) — lo confirmas tú'],
            ['transferencia', 'Transferencia bancaria — la confirmas tú'],
            ['linkPago', 'Link de pago por WhatsApp — lo creas en tu Culqi Full y lo confirmas tú'],
            ['contraEntrega', 'Pago contra entrega — cobras en efectivo al repartir'],
          ].map(([clave, texto]) => (
            <label key={clave} className="flex items-center gap-3">
              <input
                type="checkbox"
                checked={data.paymentMethods[clave] || false}
                onChange={(e) => setData({ ...data, paymentMethods: { ...data.paymentMethods, [clave]: e.target.checked } })}
                className="h-4 w-4"
              />
              <span className="text-sm">{texto}</span>
            </label>
          ))}
        </div>
        {/* Apagar la tarjeta aquí la quita del pago, pero los textos libres
            (pie de página, portada, preguntas, condiciones) siguen diciendo
            lo que se escribió en su día: prometer un medio de pago que no
            existe confunde al cliente (Ley 29571). Se listan para corregirlos. */}
        {!data.paymentMethods.culqi && textosConTarjeta.length > 0 && (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <p className="font-medium">
              La tarjeta está apagada, pero {textosConTarjeta.length === 1 ? 'este texto todavía la menciona' : `estos ${textosConTarjeta.length} textos todavía la mencionan`}:
            </p>
            <ul className="mt-2 space-y-1.5 text-xs">
              {textosConTarjeta.map((t, i) => (
                <li key={i}>
                  <strong>{t.donde}:</strong> «{t.texto.length > 140 ? `${t.texto.slice(0, 140)}…` : t.texto}»
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* El adelanto solo tiene sentido con el contra entrega encendido.
            POR QUÉ SE PIDE: el mueble se fabrica a medida. Si el cliente no
            recibe, esa pieza —de su color y su tela— no se le vende a nadie
            más. Con medio pago por delante el material está cubierto, y quien
            adelanta, recibe. En 0 se cobra todo al entregar. */}
        {data.paymentMethods.contraEntrega && (
          <label className="mt-4 block max-w-md rounded-lg border border-neutral-200 bg-neutral-50 p-3">
            <span className="text-sm font-medium text-neutral-700">
              Adelanto que pides en el contra entrega
            </span>
            <span className="mt-1 flex items-center gap-2">
              <input
                type="number"
                min="0"
                max="100"
                value={data.adelantoPorcentaje}
                onChange={(e) =>
                  setData({ ...data, adelantoPorcentaje: Math.min(Math.max(Number(e.target.value) || 0, 0), 100) })
                }
                className="w-24 rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              />
              <span className="text-sm text-neutral-600">% por Yape al pedir, el resto al recibir</span>
            </span>
            <span className="mt-2 block text-xs text-neutral-500">
              En un pedido de S/ 460 eso son{' '}
              <strong>S/ {((460 * (Number(data.adelantoPorcentaje) || 0)) / 100).toFixed(2)}</strong>{' '}
              de adelanto. Ponlo en 0 y se cobra todo al entregar.
            </span>
          </label>
        )}
        {data.paymentMethods.contraEntrega && <ProductosContraEntrega catalog={catalog} api={api} flash={flash} />}
      </section>

      <button
        onClick={guardar}
        disabled={saving}
        className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-60"
      >
        {saving ? 'Guardando...' : 'Guardar cambios'}
      </button>

    </div>
  );
}
