import { useState } from 'react';
import { useCatalog } from '../context/CatalogContext.jsx';
import BrandingTab from './BrandingTab.jsx';
import PagosTab from './PagosTab.jsx';
import EntregaTab from './EntregaTab.jsx';
import IntegrationsTab from './IntegrationsTab.jsx';
import SecurityTab from './SecurityTab.jsx';
import GarantiasTab from './GarantiasTab.jsx';
import ChatbotTab from './ChatbotTab.jsx';
import RespaldosTab from './RespaldosTab.jsx';
import VistaPrevia from '../components/VistaPrevia.jsx';

import { CategoriasTab, ColoresTab, TamanosTab } from './editor/BasicosTab.jsx';
import { PortadaTab, VitrinaTab } from './editor/PortadaTab.jsx';
import { ProductosTab } from './editor/ProductosTab.jsx';
import { StockTab } from './editor/StockTab.jsx';
import { PortafolioTab, ServiciosTab } from './editor/ServiciosTab.jsx';
import { AliadosTab } from './editor/AliadosTab.jsx';
import { ConfigTab, EncuestaTab, FaqTab, LegalTab } from './editor/TextosTab.jsx';

// Qué pantalla se ve (`sub`) lo decide el panel: cada una tiene su sitio en
// el menú del panel (src/lib/navPanel.js). Antes el editor llevaba su propio
// menú de pestañas DENTRO del menú del panel, y el dueño se perdía.
export default function CatalogEditor({ adminKey, sub = 'productos', nuevo = false, buscar }) {
  const catalog = useCatalog();
  // Sube cada vez que se guarda algo: la vista previa lo usa para refrescarse.
  const [guardadoToken, setGuardadoToken] = useState(0);
  const [verPrevia, setVerPrevia] = useState(false);
  const [msg, setMsg] = useState(null); // { text, undo? }

  // flash(texto) muestra un aviso 2.5 s. flash(texto, fn) agrega un botón
  // "Deshacer" que corre fn (para recuperar algo recién borrado) durante 8 s.
  function flash(text, undo) {
    setMsg({ text, undo });
    setTimeout(() => setMsg((m) => (m && m.text === text ? null : m)), undo ? 8000 : 2500);
  }
  async function deshacer() {
    if (!msg?.undo) return;
    const fn = msg.undo;
    setMsg(null);
    try { await fn(); } catch (err) { alert(err.message); }
  }

  async function api(method, resource, body, extraQuery = '') {
    const res = await fetch(`/api/catalog?resource=${resource}${extraQuery}`, {
      method,
      headers: {
        Authorization: `Bearer ${adminKey}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'No se pudo guardar.');
    await catalog.refetch();
    // Todo lo que se guarda pasa por aquí, así que este es el sitio para
    // avisar a la vista previa de que hay algo nuevo que mostrar.
    setGuardadoToken((n) => n + 1);
    return data;
  }

  return (
    <div className={verPrevia ? 'lg:grid lg:grid-cols-[minmax(0,1fr)_460px] lg:gap-6' : ''}>
      <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500">
        <span>Lo que guardes aquí se ve en la tienda al instante.</span>
        <button
          onClick={() => setVerPrevia((v) => !v)}
          className={`flex-shrink-0 rounded-lg border px-3 py-1.5 font-medium transition ${
            verPrevia ? 'border-ink bg-ink text-white' : 'border-neutral-300 bg-white text-ink hover:border-ink'
          }`}
        >
          {verPrevia ? '✕ Ocultar vista previa' : 'Ver cómo queda'}
        </button>
      </div>

      {msg && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-lg bg-green-50 px-4 py-2 text-sm text-green-800">
          <span>{msg.text}</span>
          {msg.undo && (
            <button
              onClick={deshacer}
              className="shrink-0 rounded-lg border border-green-300 bg-white px-3 py-1 text-xs font-medium text-green-800 hover:bg-green-100"
            >
              ↩ Deshacer
            </button>
          )}
        </div>
      )}

      {sub === 'branding' && <BrandingTab catalog={catalog} api={api} flash={flash} />}
      {sub === 'productos' && <ProductosTab catalog={catalog} api={api} flash={flash} adminKey={adminKey} nuevo={nuevo} buscar={buscar} />}
      {sub === 'stock' && <StockTab catalog={catalog} api={api} flash={flash} />}
      {sub === 'categorias' && <CategoriasTab catalog={catalog} api={api} flash={flash} />}
      {sub === 'servicios' && <ServiciosTab catalog={catalog} api={api} flash={flash} adminKey={adminKey} />}
      {sub === 'portafolio' && <PortafolioTab catalog={catalog} api={api} flash={flash} adminKey={adminKey} />}
      {sub === 'aliados' && <AliadosTab catalog={catalog} api={api} flash={flash} adminKey={adminKey} />}
      {sub === 'colores' && <ColoresTab catalog={catalog} api={api} flash={flash} adminKey={adminKey} />}
      {sub === 'tamanos' && <TamanosTab catalog={catalog} api={api} flash={flash} />}
      {sub === 'config' && <ConfigTab catalog={catalog} api={api} flash={flash} />}
      {sub === 'garantias' && <GarantiasTab catalog={catalog} api={api} flash={flash} />}
      {sub === 'chatbot' && <ChatbotTab catalog={catalog} api={api} flash={flash} />}
      {sub === 'pagos' && <PagosTab catalog={catalog} api={api} flash={flash} adminKey={adminKey} />}
      {sub === 'entrega' && <EntregaTab catalog={catalog} api={api} flash={flash} />}
      {sub === 'integraciones' && <IntegrationsTab catalog={catalog} api={api} flash={flash} adminKey={adminKey} />}
      {sub === 'security' && <SecurityTab catalog={catalog} api={api} flash={flash} />}
      {sub === 'portada' && <PortadaTab catalog={catalog} api={api} flash={flash} />}
      {sub === 'faq' && <FaqTab catalog={catalog} api={api} flash={flash} />}
      {sub === 'vitrina' && <VitrinaTab catalog={catalog} api={api} flash={flash} adminKey={adminKey} />}
      {sub === 'legal' && <LegalTab catalog={catalog} api={api} flash={flash} />}
      {sub === 'encuesta' && <EncuestaTab catalog={catalog} api={api} flash={flash} />}
      {sub === 'respaldos' && <RespaldosTab catalog={catalog} adminKey={adminKey} flash={flash} />}
      </div>

      {/* Vista previa pegada al lado: en pantallas grandes se queda fija
          mientras se hace scroll por el editor. */}
      {verPrevia && (
        <aside className="mt-6 lg:sticky lg:top-4 lg:mt-0 lg:h-[calc(100vh-2rem)]">
          <VistaPrevia
            recargarToken={guardadoToken}
            productoEjemplo={catalog.products?.find((p) => !p.oculto)?.id}
          />
        </aside>
      )}
    </div>
  );
}

