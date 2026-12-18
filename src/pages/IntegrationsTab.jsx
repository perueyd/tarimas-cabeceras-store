import { useEffect, useState } from 'react';
import { SITIO_URL } from '../data/sitio.js';

// Las direcciones del catálogo para Google Shopping, Instagram/Facebook y
// TikTok (api/_rutas/feed.js). Las plataformas las releen solas cada día, así
// que el anuncio siempre lleva el precio de la tienda (pedido del dueño,
// 18/12/2026: salir en Google Shopping).
function CatalogoParaAnuncios() {
  const [copiado, setCopiado] = useState('');
  const filas = [
    ['Google Shopping (Merchant Center)', `${SITIO_URL}/api/feed`],
    ['Instagram, Facebook y TikTok', `${SITIO_URL}/api/feed?formato=csv`],
  ];
  function copiar(url) {
    navigator.clipboard?.writeText(url).then(() => setCopiado(url)).catch(() => {});
  }
  return (
    <section className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
      <h3 className="text-lg font-semibold">🛍️ Tus productos en Google Shopping (gratis)</h3>
      <p className="mt-1 text-sm text-neutral-700">
        Tu tienda ya prepara la lista de productos con fotos, medidas y precios (también las ofertas). Google la
        vuelve a leer cada día: si cambias un precio aquí, cambia allá solo.
      </p>
      <ul className="mt-3 space-y-2">
        {filas.map(([nombre, url]) => (
          <li key={url} className="rounded-lg bg-white p-3">
            <p className="text-xs font-medium text-neutral-500">{nombre}</p>
            <div className="mt-1 flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate text-sm">{url}</code>
              <button type="button" onClick={() => copiar(url)} className="shrink-0 rounded-lg border border-neutral-300 px-3 py-1.5 text-xs">
                {copiado === url ? '✓ Copiado' : 'Copiar'}
              </button>
            </div>
          </li>
        ))}
      </ul>
      <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-neutral-700">
        <li>Entra a <strong>merchants.google.com</strong> con tu cuenta de Google y crea tu cuenta (Perú, soles).</li>
        <li>Verifica tu web: como ya la verificaste en Search Console con la misma cuenta, suele ser un clic.</li>
        <li>Busca <strong>«Fuentes de datos»</strong> → agregar productos desde un archivo → «Agregar una URL» y pega la primera dirección. Elige que se lea cada día. (Google cambia los nombres de los menús a menudo: si no lo ves, busca «fuentes de datos» en su buscador.)</li>
        <li>Pon tus envíos y devoluciones (Lima) en Configuración. Google tarda de 3 a 7 días en revisar.</li>
      </ol>
    </section>
  );
}

export default function IntegrationsTab({ catalog, api, flash, adminKey }) {
  const cfg = catalog.storeConfig || {};
  const integrations = cfg.integrations || {};
  const [data, setData] = useState({
    instagramShop: { activo: integrations.instagramShop?.activo || false, businessId: integrations.instagramShop?.businessId || '', token: integrations.instagramShop?.token || '' },
    tiktokShop: { activo: integrations.tiktokShop?.activo || false, shopId: integrations.tiktokShop?.shopId || '', token: integrations.tiktokShop?.token || '' },
    googleAds: { activo: integrations.googleAds?.activo || false, clientId: integrations.googleAds?.clientId || '', accessToken: integrations.googleAds?.accessToken || '' },
    mailchimp: { activo: integrations.mailchimp?.activo || false, apiKey: integrations.mailchimp?.apiKey || '', listId: integrations.mailchimp?.listId || '' },
    slack: { activo: integrations.slack?.activo || false, webhookUrl: integrations.slack?.webhookUrl || '' },
  });
  const [saving, setSaving] = useState(false);

  // Las claves de estas integraciones ya NO viajan en el /api/catalog público
  // (cualquiera podría leerlas). Se piden aparte, con la clave del panel.
  useEffect(() => {
    let cancelado = false;
    fetch('/api/catalog', { headers: { Authorization: `Bearer ${adminKey}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const i = d?.storeConfig?.integrations;
        if (!cancelado && i) setData((prev) => ({ ...prev, ...i }));
      })
      .catch(() => {});
    return () => { cancelado = true; };
  }, [adminKey]);

  async function guardar() {
    setSaving(true);
    try {
      await api('POST', 'config', { integrations: data });
      flash('Integraciones actualizadas.');
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-lg bg-blue-50 p-3 text-sm text-blue-900">
        Conecta tu tienda con Instagram, TikTok, Google Ads, Email y Slack.
      </div>

      <CatalogoParaAnuncios />

      <section>
        <h3 className="mb-4 text-lg font-semibold">📱 Instagram Shop</h3>
        <div className="space-y-3">
          <label className="flex items-center gap-3">
            <input
              type="checkbox"
              checked={data.instagramShop.activo}
              onChange={(e) => setData({ ...data, instagramShop: { ...data.instagramShop, activo: e.target.checked } })}
              className="h-4 w-4"
            />
            <span className="text-sm">Habilitar Instagram Shop</span>
          </label>
          <input
            type="text"
            value={data.instagramShop.businessId}
            onChange={(e) => setData({ ...data, instagramShop: { ...data.instagramShop, businessId: e.target.value } })}
            placeholder="Business ID"
            className="w-full rounded border border-neutral-300 px-3 py-2 text-sm"
          />
          <textarea
            value={data.instagramShop.token}
            onChange={(e) => setData({ ...data, instagramShop: { ...data.instagramShop, token: e.target.value } })}
            placeholder="Access Token"
            rows={2}
            className="w-full rounded border border-neutral-300 px-3 py-2 text-sm font-mono text-xs"
          />
        </div>
      </section>

      <section>
        <h3 className="mb-4 text-lg font-semibold">🎵 TikTok Shop</h3>
        <div className="space-y-3">
          <label className="flex items-center gap-3">
            <input
              type="checkbox"
              checked={data.tiktokShop.activo}
              onChange={(e) => setData({ ...data, tiktokShop: { ...data.tiktokShop, activo: e.target.checked } })}
              className="h-4 w-4"
            />
            <span className="text-sm">Habilitar TikTok Shop</span>
          </label>
          <input
            type="text"
            value={data.tiktokShop.shopId}
            onChange={(e) => setData({ ...data, tiktokShop: { ...data.tiktokShop, shopId: e.target.value } })}
            placeholder="Shop ID"
            className="w-full rounded border border-neutral-300 px-3 py-2 text-sm"
          />
          <textarea
            value={data.tiktokShop.token}
            onChange={(e) => setData({ ...data, tiktokShop: { ...data.tiktokShop, token: e.target.value } })}
            placeholder="Access Token"
            rows={2}
            className="w-full rounded border border-neutral-300 px-3 py-2 text-sm font-mono text-xs"
          />
        </div>
      </section>

      <section>
        <h3 className="mb-4 text-lg font-semibold">🔍 Google Ads</h3>
        <div className="space-y-3">
          <label className="flex items-center gap-3">
            <input
              type="checkbox"
              checked={data.googleAds.activo}
              onChange={(e) => setData({ ...data, googleAds: { ...data.googleAds, activo: e.target.checked } })}
              className="h-4 w-4"
            />
            <span className="text-sm">Habilitar Google Ads automáticos</span>
          </label>
          <input type="text" value={data.googleAds.clientId} onChange={(e) => setData({ ...data, googleAds: { ...data.googleAds, clientId: e.target.value } })} placeholder="Client ID" className="w-full rounded border border-neutral-300 px-3 py-2 text-sm" />
          <textarea value={data.googleAds.accessToken} onChange={(e) => setData({ ...data, googleAds: { ...data.googleAds, accessToken: e.target.value } })} placeholder="Access Token" rows={2} className="w-full rounded border border-neutral-300 px-3 py-2 text-sm font-mono text-xs" />
        </div>
      </section>

      <section>
        <h3 className="mb-4 text-lg font-semibold">📧 Mailchimp</h3>
        <div className="space-y-3">
          <label className="flex items-center gap-3">
            <input
              type="checkbox"
              checked={data.mailchimp.activo}
              onChange={(e) => setData({ ...data, mailchimp: { ...data.mailchimp, activo: e.target.checked } })}
              className="h-4 w-4"
            />
            <span className="text-sm">Habilitar Mailchimp</span>
          </label>
          <input type="password" value={data.mailchimp.apiKey} onChange={(e) => setData({ ...data, mailchimp: { ...data.mailchimp, apiKey: e.target.value } })} placeholder="API Key" className="w-full rounded border border-neutral-300 px-3 py-2 text-sm font-mono" />
          <input type="text" value={data.mailchimp.listId} onChange={(e) => setData({ ...data, mailchimp: { ...data.mailchimp, listId: e.target.value } })} placeholder="List ID" className="w-full rounded border border-neutral-300 px-3 py-2 text-sm" />
        </div>
      </section>

      <section>
        <h3 className="mb-4 text-lg font-semibold">💬 Slack</h3>
        <div className="space-y-3">
          <label className="flex items-center gap-3">
            <input
              type="checkbox"
              checked={data.slack.activo}
              onChange={(e) => setData({ ...data, slack: { ...data.slack, activo: e.target.checked } })}
              className="h-4 w-4"
            />
            <span className="text-sm">Notificar pedidos en Slack</span>
          </label>
          <textarea value={data.slack.webhookUrl} onChange={(e) => setData({ ...data, slack: { ...data.slack, webhookUrl: e.target.value } })} placeholder="Webhook URL" rows={2} className="w-full rounded border border-neutral-300 px-3 py-2 text-sm font-mono text-xs" />
        </div>
      </section>

      <button onClick={guardar} disabled={saving} className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-60">
        {saving ? 'Guardando...' : 'Guardar integraciones'}
      </button>
    </div>
  );
}
