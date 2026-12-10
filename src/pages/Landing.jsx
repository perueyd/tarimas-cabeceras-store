import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import RecentOrdersSection from '../components/RecentOrdersSection.jsx';
import ProductImage from '../components/ProductImage.jsx';
import ServiciosEnPortada from '../components/ServiciosEnPortada.jsx';
import { resolveProductImage, useCatalog } from '../context/CatalogContext.jsx';
import { getEffectivePrice } from '../lib/pricing.js';
import { datosDelNegocio, useMeta } from '../lib/meta.js';

// Colores que se muestran como chips interactivos en el hero.
const HERO_COLORS = ['gris', 'beige', 'azul', 'vino', 'negro'];

// Un botón puede apuntar dentro de la web (/tienda) o afuera (https://wa.me/...).
function CtaLink({ to, className, children }) {
  if (/^https?:\/\//i.test(to)) {
    return (
      <a href={to} target="_blank" rel="noreferrer" className={className}>
        {children}
      </a>
    );
  }
  return (
    <Link to={to} className={className}>
      {children}
    </Link>
  );
}

const LANDING_DEFAULTS = {
  eyebrow: 'Hecho en Perú · Envíos a todo el país',
  titulo1: 'Tu dormitorio,',
  titulo2: 'en el color que imaginas.',
  descripcion: 'Tarimas, cabeceras y muebles a medida. Toca un color y mira cómo cambia la escena — así de fácil será elegir el tuyo.',
  cta1Label: 'Explorar la tienda',
  cta1Url: '/tienda',
  cta2Label: 'Ver cabeceras',
  cta2Url: '/tienda?categoria=cabeceras',
  categoriasTitulo: 'Todo para tu hogar',
  categoriasDescripcion: 'Empezamos con tarimas y cabeceras. Muy pronto: melamina, salas, comedores y sofás cama.',
  comoFunciona: {
    titulo: 'Comprar es simple',
    pasos: [
      { titulo: 'Elige y personaliza', texto: 'Selecciona el modelo, el tamaño y el color que combine con tu espacio.' },
      { titulo: 'Paga seguro', texto: 'Con tarjeta o Yape a través de Culqi, en soles y sin complicaciones.' },
      { titulo: 'Recíbelo en casa', texto: 'Coordinamos la entrega e instalación según tu distrito.' },
    ],
  },
};

const GRID_COLS_SM = { 1: 'sm:grid-cols-1', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3', 4: 'sm:grid-cols-4' };

export default function Landing() {
  const { categories, colors, storeConfig, products: todosProductos, currencyFormatter } = useCatalog();
  // La portada solo muestra productos visibles (los "ocultos" son borradores).
  const products = todosProductos.filter((p) => !p.oculto);
  const landing = { ...LANDING_DEFAULTS, ...(storeConfig.landing || {}) };

  // Los datos del negocio para Google: dirección, teléfono y RUC reales, los
  // mismos que ya están publicados por obligación legal. Es lo que alimenta
  // la ficha lateral del buscador.
  useMeta({ datos: datosDelNegocio(storeConfig) });
  const [heroColor, setHeroColor] = useState(() => colors.find((c) => c.id === 'azul') || colors[0]);
  // El hero avisa si el mueble mostrado combina dos telas, para invitar a
  // entrar al producto y elegirlas (aquí solo se muestra una: ver abajo).
  const [heroDosTelas, setHeroDosTelas] = useState(false);
  const sceneRef = useRef(null);
  const revealRefs = useRef([]);

  // Vitrina rotativa: muestra productos reales del catálogo, uno cada pocos
  // segundos. Se pausa al pasar el mouse y respeta "reducir movimiento".
  //
  // POR QUÉ SOLO SEIS Y NO LOS 49: cada vuelta descarga la foto entera del
  // producto que toca, unos 130 KB. Recorriendo el catálogo completo, medido
  // en la tienda publicada con la portada abierta y sin tocar nada: 36 fotos
  // y 4,1 MB bajados, y seguía a unos 19 KB por segundo hasta completar el
  // catálogo — cerca de 6,5 MB por visita. Esos datos móviles los paga el
  // cliente, y el ancho de banda del plan gratuito lo pagas tú. Debajo
  // salían además 53 puntitos, que a esa cantidad ya no indican nada.
  //
  // Seis es lo que alguien alcanza a ver antes de bajar. Son los seis
  // PRIMEROS del catálogo, así que para cambiar los de la portada basta con
  // reordenar los productos en el panel: no hay una lista aparte que
  // mantener ni un sitio más donde se pueda quedar desactualizada.
  const EN_LA_VITRINA = 6;
  const vitrina = useMemo(() => products.slice(0, EN_LA_VITRINA), [products]);
  const [heroIdx, setHeroIdx] = useState(0);
  const pausedRef = useRef(false);
  useEffect(() => {
    if (vitrina.length <= 1) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;
    const timer = setInterval(() => {
      if (!pausedRef.current) setHeroIdx((i) => (i + 1) % vitrina.length);
    }, 4000);
    return () => clearInterval(timer);
  }, [vitrina.length]);
  const heroProduct = vitrina.length ? vitrina[heroIdx % vitrina.length] : null;

  // Segundo botón: va rotando entre las categorías ACTIVAS ("Ver cabeceras",
  // "Ver tarimas"...). Con una sola categoría activa se queda fija en esa, y si
  // no hay ninguna activa usa el texto/vínculo configurados en el panel.
  const categoriasActivas = categories.filter((c) => c.active);
  const [ctaIdx, setCtaIdx] = useState(0);
  useEffect(() => {
    if (categoriasActivas.length <= 1) return undefined;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return undefined;
    const timer = setInterval(() => {
      setCtaIdx((i) => (i + 1) % categoriasActivas.length);
    }, 3500);
    return () => clearInterval(timer);
  }, [categoriasActivas.length]);

  const catCta = categoriasActivas.length
    ? categoriasActivas[ctaIdx % categoriasActivas.length]
    : null;
  const cta2 = catCta
    ? { label: `Ver ${catCta.label.toLowerCase()}`, url: `/tienda?categoria=${catCta.id}` }
    : { label: landing.cta2Label, url: landing.cta2Url };
  const heroCheapestSizeId = heroProduct
    ? Object.entries(heroProduct.sizePricing || {}).sort((a, b) => a[1] - b[1])[0]?.[0]
    : null;
  const heroPrice = heroProduct && heroCheapestSizeId ? getEffectivePrice(heroProduct, heroCheapestSizeId) : null;
  const heroMin = heroPrice?.final ?? 0;
  // Si el catálogo se queda sin colores (o el elegido se borró desde el panel),
  // heroColor puede ser undefined: sin esta red, la portada revienta entera.
  const colorSeguro = heroColor || colors[0] || { id: '', label: '', hex: '#cccccc' };
  const heroImg = heroProduct ? resolveProductImage(heroProduct, colorSeguro.id) : null;

  // Parallax sutil con el mouse (desactivado si el usuario prefiere menos movimiento).
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;
    function onMove(e) {
      const el = sceneRef.current;
      if (!el) return;
      const { innerWidth, innerHeight } = window;
      const x = (e.clientX / innerWidth - 0.5) * 10;
      const y = (e.clientY / innerHeight - 0.5) * 6;
      el.style.transform = `translate(${x}px, ${y}px)`;
    }
    window.addEventListener('mousemove', onMove);
    return () => window.removeEventListener('mousemove', onMove);
  }, []);

  // Aparición de secciones al hacer scroll.
  useEffect(() => {
    const mostrarTodo = () =>
      revealRefs.current.forEach((el) => el && el.classList.add('is-visible'));

    // Navegador muy viejo sin IntersectionObserver: mostramos todo de una.
    if (typeof IntersectionObserver === 'undefined') {
      mostrarTodo();
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) =>
        entries.forEach((entry) => {
          if (entry.isIntersecting) entry.target.classList.add('is-visible');
        }),
      { threshold: 0.15 }
    );
    revealRefs.current.forEach((el) => el && observer.observe(el));
    // Red de seguridad: si por algún motivo el observador no dispara en cierto
    // celular, el contenido igual aparece a los 2 s en vez de quedar invisible
    // (secciones en opacity:0). Así nunca se ve la "página en blanco".
    const fallback = setTimeout(mostrarTodo, 2000);
    return () => {
      clearTimeout(fallback);
      observer.disconnect();
    };
  }, []);

  const addReveal = (el) => {
    if (el && !revealRefs.current.includes(el)) revealRefs.current.push(el);
  };

  return (
    <main>
      {/* ================= HERO ================= */}
      <section className="relative overflow-hidden border-b border-neutral-100 bg-white">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-8 px-4 py-10 sm:gap-12 sm:px-6 sm:py-16 lg:grid-cols-2 lg:py-20">
          <div className="flex flex-col">
            <p className="mb-4 inline-block rounded-full border border-neutral-200 bg-neutral-50 px-4 py-1.5 text-[11px] font-semibold uppercase tracking-widest text-neutral-600">
              {landing.eyebrow}
            </p>
            <h1 className="text-3xl font-bold leading-tight tracking-tight sm:text-4xl md:text-5xl [text-wrap:balance]">
              {landing.titulo1}
              <br />
              <span className="text-neutral-500">{landing.titulo2}</span>
            </h1>
            <p className="mt-4 max-w-lg text-base text-neutral-600 sm:mt-5 sm:text-lg">
              {landing.descripcion}
            </p>

            {/* Chips de color interactivos */}
            <div className="mt-6 flex flex-wrap items-center gap-2 sm:gap-3">
              {/* Se descartan los colores que ya no existen: si el dueño borra
                  o renombra uno desde el panel, `find` devolvía undefined y
                  leer `c.label` dejaba la PORTADA ENTERA en blanco. */}
              {HERO_COLORS.map((id) => colors.find((k) => k.id === id)).filter(Boolean).map((c) => {
                const id = c.id;
                return (
                  <button
                    key={id}
                    aria-label={`Ver en color ${c.label}`}
                    title={c.label}
                    onClick={() => setHeroColor(c)}
                    className={`h-11 w-11 rounded-full border-2 transition-all hover:scale-110 ${
                      colorSeguro.id === id ? 'scale-110 ring-3 ring-neutral-900 ring-offset-2 border-neutral-900' : 'border-neutral-300'
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                );
              })}
              <span className="ml-2 text-sm text-neutral-600 font-medium">{colorSeguro.label}</span>
            </div>

            {/* UNA sola llamada a la acción dominante.

                Antes había dos botones del mismo peso — mismo tamaño, misma
                tipografía, uno negro y otro con borde grueso — y ambos
                llevaban al catálogo. Dos opciones que valen lo mismo no
                ayudan a elegir: hacen dudar. Quien duda, no pulsa.

                El atajo a la categoría no se quita, pasa a ser un enlace
                discreto: sigue ahí para quien ya sabe lo que busca, sin
                competir con el botón principal. */}
            <div className="mt-8 flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-6">
              <CtaLink
                to={landing.cta1Url}
                className="w-full rounded-lg bg-neutral-900 px-8 py-3.5 text-center text-sm font-semibold text-white transition hover:bg-black active:scale-95 sm:w-auto"
              >
                {landing.cta1Label}
              </CtaLink>
              <CtaLink
                to={cta2.url}
                className="text-sm font-medium capitalize text-neutral-600 underline-offset-4 transition hover:text-ink hover:underline"
              >
                {cta2.label} →
              </CtaLink>
            </div>
          </div>

          {/* Vitrina rotativa: los productos reales del catálogo van pasando solos,
              teñidos con el color elegido. Se pausa al pasar el mouse. */}
          <div ref={sceneRef} className="transition-transform duration-300 ease-out will-change-transform">
            {heroProduct && (
              <Link
                to={`/producto/${heroProduct.id}`}
                onMouseEnter={() => { pausedRef.current = true; }}
                onMouseLeave={() => { pausedRef.current = false; }}
                className="group block"
              >
                <div key={heroProduct.id} className="hero-slide relative overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-100">
                  <div className="relative aspect-[4/3] w-full p-6">
                    {/* Usa el MISMO componente que la página del producto en vez de
                        repetir aquí la lógica de teñido: así el hero hereda solos el
                        ajuste de brillo por foto, la detección de dos telas y el
                        aviso cuando falta la imagen. Antes esto estaba duplicado y
                        se quedó atrás cuando se corrigió el teñido. */}
                    <ProductImage
                      baseImage={heroImg.src}
                      colorHex={colorSeguro.hex}
                      onDosTelas={setHeroDosTelas}
                      alt={heroProduct.name}
                      className="h-full w-full bg-transparent"
                      tintable={heroImg.tintable}
                    />
                  </div>
                  {/* Etiqueta del producto */}
                  <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 bg-gradient-to-t from-black/60 to-transparent px-5 pb-4 pt-10 text-white">
                    <div>
                      <p className="text-sm font-medium">
                        {heroProduct.name}
                        {heroDosTelas && (
                          <span className="ml-2 rounded-full bg-white/25 px-2 py-0.5 text-[10px] font-medium">
                            combina 2 telas
                          </span>
                        )}
                      </p>
                      <p className="text-xs opacity-80">
                        Desde {currencyFormatter.format(heroMin)}
                        {heroPrice?.discountPercent > 0 && (
                          <span className="ml-1.5 rounded-full bg-red-500/90 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                            -{heroPrice.discountPercent}%
                          </span>
                        )}
                      </p>
                    </div>
                    <span className="rounded-full bg-white/90 px-4 py-1.5 text-xs font-medium text-ink transition group-hover:bg-white">
                      Ver producto →
                    </span>
                  </div>
                </div>
              </Link>
            )}

            {/* Puntos indicadores: cuál producto de la vitrina se ve.
                El punto que se ve es el <span>; el botón es transparente y
                más grande para tocarlo fácil. Antes el punto ERA el botón, y
                en el celular la regla de «todo botón mide 44 px» (index.css)
                lo volvía un círculo gris grande que parecía otra fila de
                colores sin nombre (lo vio el dueño, 10/12/2026). */}
            {vitrina.length > 1 && (
              <div className="mt-1 flex justify-center">
                {vitrina.map((p, i) => {
                  const actual = i === heroIdx % vitrina.length;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      aria-label={`Ver ${p.name}`}
                      aria-current={actual || undefined}
                      onClick={() => setHeroIdx(i)}
                      className="group flex h-8 items-center justify-center px-1"
                    >
                      <span
                        className={`block h-1.5 rounded-full transition-all ${
                          actual ? 'w-6 bg-ink' : 'w-1.5 bg-neutral-300 group-hover:bg-neutral-400'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            )}
            {/* neutral-400 sobre blanco da un contraste de 2,5 y la norma de
                accesibilidad pide 4,5 para texto pequeño: era ilegible para
                quien no ve bien, y en un móvil a pleno sol para cualquiera.
                neutral-500 llega a 4,6 y se sigue viendo como texto
                secundario. */}
            <p className="mt-2 text-center text-xs text-neutral-500">
              Nuestros muebles — el color se aplica al instante en cada producto.
            </p>
          </div>
        </div>
      </section>

      {/* ================= ÚLTIMAS COMPRAS + TRUST BADGES ================= */}
      <RecentOrdersSection />

      {/* ================= CATEGORÍAS ================= */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:py-16 md:py-20">
        <div ref={addReveal} className="reveal">
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{landing.categoriasTitulo}</h2>
          <p className="mt-3 max-w-2xl text-base text-neutral-600 sm:text-lg">{landing.categoriasDescripcion}</p>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 sm:gap-6">
          {categories.map((cat, i) => {
            const inner = (
              <div
                ref={addReveal}
                className="reveal group relative overflow-hidden rounded-xl border border-neutral-200 bg-white p-6 transition-all hover:shadow-lg hover:border-neutral-300 sm:p-8"
                style={{ transitionDelay: `${i * 60}ms` }}
              >
                <div className="flex items-start justify-between">
                  <h3 className="text-lg font-semibold text-neutral-900 sm:text-xl">{cat.label}</h3>
                  {cat.active ? (
                    <span className="translate-x-0 text-2xl text-neutral-400 transition-transform group-hover:translate-x-1">→</span>
                  ) : (
                    <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700">
                      Próximamente
                    </span>
                  )}
                </div>
                <p className="mt-3 text-sm text-neutral-600 leading-relaxed">
                  {cat.description ||
                    (cat.active
                      ? 'Disponible ahora — elige tamaño y color.'
                      : 'Estamos preparando esta línea. Vuelve pronto.')}
                </p>
              </div>
            );
            return cat.active ? (
              <Link key={cat.id} to={`/tienda?categoria=${cat.id}`} className="block transition-transform hover:scale-105">{inner}</Link>
            ) : (
              <div key={cat.id} className="cursor-default opacity-75 transition-opacity hover:opacity-100">{inner}</div>
            );
          })}
        </div>
      </section>

      {/* ================= SERVICIOS Y PORTAFOLIO ================= */}
      <ServiciosEnPortada />

      {/* ================= CÓMO FUNCIONA ================= */}
      <section className="border-t border-neutral-100 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:py-16 md:py-20">
          <h2 ref={addReveal} className="reveal text-2xl font-bold tracking-tight sm:text-3xl">
            {landing.comoFunciona.titulo}
          </h2>
          {landing.comoFunciona.pasos.length > 0 && (
            <div className={`mt-10 grid grid-cols-1 gap-6 sm:gap-8 ${GRID_COLS_SM[Math.min(landing.comoFunciona.pasos.length, 4)] || 'sm:grid-cols-3'}`}>
              {landing.comoFunciona.pasos.map((paso, i) => (
                <div
                  key={i}
                  ref={addReveal}
                  className="reveal rounded-xl border border-neutral-200 bg-neutral-50 p-6 sm:p-8 hover:shadow-md transition-shadow"
                  style={{ transitionDelay: `${i * 80}ms` }}
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-neutral-900 text-white font-bold text-lg">
                    {i + 1}
                  </div>
                  <h3 className="mt-4 text-lg font-semibold text-neutral-900 sm:text-xl">{paso.titulo}</h3>
                  <p className="mt-2 text-sm text-neutral-600 leading-relaxed">{paso.texto}</p>
                </div>
              ))}
            </div>
          )}

          <div ref={addReveal} className="reveal mt-12 text-center">
            <Link
              to="/tienda"
              className="inline-block rounded-lg bg-neutral-900 px-8 py-3 text-sm font-semibold text-white transition hover:bg-black active:scale-95"
            >
              Ir a la tienda
            </Link>
          </div>
        </div>
      </section>

      {/* ================= PREGUNTAS FRECUENTES ================= */}
      {Array.isArray(storeConfig.faq) && storeConfig.faq.length > 0 && (
        <section className="border-t border-neutral-200">
          <div className="mx-auto max-w-3xl px-4 py-16">
            <h2 ref={addReveal} className="reveal text-2xl font-semibold tracking-tight">
              Preguntas frecuentes
            </h2>
            <div ref={addReveal} className="reveal mt-6 divide-y divide-neutral-200 border-y border-neutral-200">
              {storeConfig.faq.map((item, i) => (
                <details key={i} className="group py-4">
                  <summary className="flex cursor-pointer items-center justify-between gap-3 text-sm font-medium text-neutral-800 marker:content-['']">
                    {item.q}
                    <span className="shrink-0 text-neutral-400 transition-transform group-open:rotate-180">▾</span>
                  </summary>
                  <p className="mt-3 text-sm leading-relaxed text-neutral-500">{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      )}
    </main>
  );
}
