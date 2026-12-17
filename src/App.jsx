import { Suspense, useEffect } from 'react';
import { lazyConRecarga } from './lib/cargarPieza.js';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import { Route, Routes, useLocation } from 'react-router-dom';
import { initAnalytics, trackPageView } from './lib/analytics.js';
import { contarVisita } from './lib/visitas.js';
import Header from './components/Header.jsx';
import FranjaAnuncio from './components/FranjaAnuncio.jsx';
import { anuncioParaMostrar, mostrarFranja } from './lib/anuncio.js';
import { useCatalog } from './context/CatalogContext.jsx';
import Footer from './components/Footer.jsx';
import WhatsAppButton from './components/WhatsAppButton.jsx';
import BarraInferior from './components/BarraInferior.jsx';
import { mostrarBarraInferior } from './lib/barraInferior.js';
import AvisoCookies from './components/AvisoCookies.jsx';
import Landing from './pages/Landing.jsx';
import Home from './pages/Home.jsx';
import ProductDetail from './pages/ProductDetail.jsx';
import Cart from './pages/Cart.jsx';
import Checkout from './pages/Checkout.jsx';
import ThankYou from './pages/ThankYou.jsx';
// El panel de administración se carga SOLO cuando el dueño entra a /panel.
// Antes viajaba en el mismo paquete que la tienda, así que cada cliente
// descargaba las ~20 pestañas del panel, el asistente de voz y la vista previa
// antes de poder ver la portada. Con datos móviles en Perú eso son segundos de
// espera por código que un comprador nunca ejecuta.
const Orders = lazyConRecarga(() => import('./pages/Orders.jsx'));

// Por la misma razón, estos dos tampoco viajan en el paquete inicial:
//   · el armador de dormitorio y la página de servicios son páginas enteras
//     que la mayoría no abre;
//   · el chat aparece abajo a la derecha, pero quien no lo toca no necesita
//     su código para ver la portada.
const ArmarDormitorio = lazyConRecarga(() => import('./pages/ArmarDormitorio.jsx'));
const Servicios = lazyConRecarga(() => import('./pages/Servicios.jsx'));
// La página del live solo la abre quien viene de una transmisión.
const Live = lazyConRecarga(() => import('./pages/Live.jsx'));
// La constancia de un pedido: solo la abre quien acaba de comprar.
const ConstanciaPage = lazyConRecarga(() => import('./pages/ConstanciaPage.jsx'));
const Garantia = lazyConRecarga(() => import('./pages/Garantia.jsx'));
const Taller = lazyConRecarga(() => import('./pages/Taller.jsx'));
const ChatbotWidget = lazyConRecarga(() => import('./components/ChatbotWidget.jsx'));
import Track from './pages/Track.jsx';
import ComplaintsBook from './pages/ComplaintsBook.jsx';
import LegalPage from './pages/LegalPage.jsx';
import NotFound from './pages/NotFound.jsx';

function AnalyticsTracker() {
  const location = useLocation();

  useEffect(() => {
    // No arranca nada si el visitante aún no ha aceptado las cookies.
    initAnalytics();
    // Si acepta después, se arranca en ese momento sin recargar.
    const alCambiar = () => initAnalytics();
    window.addEventListener('ed-consentimiento', alCambiar);
    return () => window.removeEventListener('ed-consentimiento', alCambiar);
  }, []);

  useEffect(() => {
    // /taller lleva su clave privada en el enlace y la usa el propio negocio:
    // ni Google, ni Meta, ni el contador de visitas.
    if (location.pathname.startsWith('/taller')) return;
    trackPageView(location.pathname);
    // Contador propio. A diferencia del de arriba, este funciona acepte o no
    // las cookies, porque no guarda nada de la persona — y es, hoy por hoy, lo
    // único que le dice al dueño si entra alguien a su tienda.
    contarVisita(location.pathname);
  }, [location.pathname]);

  return null;
}

// El cambio de página en React Router no reinicia el scroll solo (a
// diferencia de una recarga normal) — sin esto, si el cliente entra a un
// producto desde el medio de un catálogo con scroll, la nueva página abre a
// la mitad en vez de arriba. Se activa con cada cambio de ruta (no con
// cambios de "?categoria=" dentro de la misma página, para no interrumpir al
// cliente mientras filtra la tienda).
function ScrollToTop() {
  const { hash, pathname } = useLocation();
  useEffect(() => {
    // Si la dirección pide un trozo concreto (#opiniones, por ejemplo), subir
    // arriba del todo es justo lo contrario de lo que pidió quien entró. Pasa
    // con el enlace que se le manda al cliente para que deje su opinión.
    if (hash) return;
    window.scrollTo(0, 0);
  }, [pathname, hash]);
  return null;
}

export default function App() {
  // El panel es una herramienta de trabajo, no una página más de la tienda.
  //
  // Antes el dueño veía encima de su panel la cabecera del cliente (con
  // carrito incluido), el botón de WhatsApp, el chat público y su propio
  // aviso de cookies. Cuatro cosas pensadas para vender, tapando aquello con
  // lo que gestiona el negocio — y el chat y el WhatsApp además se ponían
  // literalmente encima de las fichas de pedido.
  const { pathname } = useLocation();
  // El panel vive en /panel (antes /pedidos, cambiado a pedido del dueño el
  // 25/11/2026). La dirección vieja ya no abre nada.
  const enElPanel = pathname.startsWith('/panel');
  // En la página del live, los dos botones flotantes (WhatsApp y chat) caían
  // justo encima del botón «Ver mi oferta» en el celular. Ahí la persona viene
  // a una sola cosa y tiene diez segundos: no se le pone nada delante.
  const enElLive = pathname.startsWith('/live');
  // En la constancia los botones flotantes (WhatsApp y chat) tapaban la tabla
  // en el celular y salían al imprimirla o guardarla en PDF.
  const enLaConstancia = pathname === '/constancia';
  // En la ficha el WhatsApp va por encima de la barra de compra.
  const enLaFicha = pathname.startsWith('/producto/');
  // El chat ya no tiene botón flotante (11/12/2026, el dueño se quedó solo
  // con el de WhatsApp): se abre desde el menú. Sin botón no tapa nada, así
  // que está en todas las páginas de la tienda menos el taller (privado).
  const sinChat = pathname === '/taller';
  // Celular: botones abajo (src/lib/barraInferior.js). Con la barra, lo de
  // abajo de la página y los botones flotantes suben lo que mide (4 rem).
  const conBarra = mostrarBarraInferior(pathname);
  // La franja y la cabecera van juntas y pegadas arriba al bajar (pedido del
  // dueño, 17/12/2026: «que al deslizar se quede fijo»). `--alto-cabecera`
  // dice cuánto tapan, para lo que se pega debajo o salta a un ancla.
  const { storeConfig } = useCatalog();
  const conFranja = !enElPanel && mostrarFranja(pathname) && Boolean(anuncioParaMostrar(storeConfig));

  return (
    <div
      className={`flex min-h-screen flex-col ${conBarra ? 'max-sm:pb-16' : ''}`}
      style={{ '--alto-cabecera': conFranja ? '112px' : '76px' }}
    >
      <AnalyticsTracker />
      <ScrollToTop />
      {/* Franja de anuncio (tarjetas, cuotas, link de pago) y cabecera, pegadas arriba. */}
      {!enElPanel && (
        <div className="sticky top-0 z-20">
          {conFranja && <FranjaAnuncio />}
          <Header conBarra={conBarra} />
        </div>
      )}
      <div className="flex-1">
        <Suspense
          fallback={
            <main className="mx-auto max-w-3xl px-4 py-20 text-center text-sm text-neutral-500">
              Cargando…
            </main>
          }
        >
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/tienda" element={<Home />} />
          <Route path="/arma-tu-dormitorio" element={<ArmarDormitorio />} />
          <Route path="/servicios" element={<Servicios />} />
          <Route path="/live" element={<Live />} />
          <Route path="/producto/:id" element={<ProductDetail />} />
          <Route path="/carrito" element={<Cart />} />
          <Route path="/checkout" element={<Checkout />} />
          <Route path="/gracias" element={<ThankYou />} />
          <Route path="/panel" element={<Orders />} />
          <Route path="/seguimiento" element={<Track />} />
          <Route path="/garantia" element={<Garantia />} />
          <Route path="/taller" element={<Taller />} />
          <Route path="/constancia" element={<ConstanciaPage />} />
          <Route path="/libro-de-reclamaciones" element={<ComplaintsBook />} />
          <Route path="/politica-privacidad" element={<LegalPage which="privacidad" />} />
          <Route path="/terminos-condiciones" element={<LegalPage which="terminos" />} />
          <Route path="/cambios-y-devoluciones" element={<LegalPage which="devoluciones" />} />
          {/* Cualquier otra dirección: antes quedaba una página en blanco. */}
          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
      </div>
      {!enElPanel && (
        <>
          <Footer />
          {!enElLive && !enLaConstancia && (
            <WhatsAppButton sobreBarra={enLaFicha} sobreBarraInferior={conBarra} />
          )}
          {/* Si el chat no se puede cargar, se queda sin chat; el resto de
              la página sigue en pie (antes se caía la página entera). */}
          {!sinChat && (
            <ErrorBoundary silencioso>
              <Suspense fallback={null}>
                <ChatbotWidget sobreBarraInferior={conBarra} />
              </Suspense>
            </ErrorBoundary>
          )}
          {conBarra && <BarraInferior />}
          <AvisoCookies />
        </>
      )}
    </div>
  );
}
