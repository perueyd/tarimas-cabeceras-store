import { Suspense, useEffect, useMemo, useState } from 'react';
import { reglaDelPedido, reglasDeEntrega, textoDePlazo, tipoDeEntrega, resumenDePlazo } from '../lib/entrega.js';
import { lazyConRecarga } from '../lib/cargarPieza.js';
import ErrorBoundary from '../components/ErrorBoundary.jsx';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { medidaInicial, medidaRecordada, recordarMedida } from '../lib/medidaElegida.js';
import ProductImage from '../components/ProductImage.jsx';
import { fotoChica } from '../lib/fotoChica.js';
import { siguienteIndice, useDeslizarFotos } from '../lib/deslizarFotos.js';
import ColorPicker from '../components/ColorPicker.jsx';
import ProductZoomModal from '../components/ProductZoomModal.jsx';
import BotonCompartir from '../components/BotonCompartir.jsx';
import RecommendedProducts from '../components/RecommendedProducts.jsx';
import { useCart } from '../context/CartContext.jsx';
import { resolveProductImage, useCatalog } from '../context/CatalogContext.jsx';
import { datosDeProducto, useMeta } from '../lib/meta.js';
import { trackAddToCart } from '../lib/analytics.js';
import { getUnitPrice } from '../lib/pricing.js';
import { seCotiza, soloSeCotiza } from '../lib/cotizar.js';
import CotizarMedida from '../components/CotizarMedida.jsx';
import { enlaceWhatsApp, mensajePedirLink, whatsappDelNegocio } from '../lib/linkPago.js';
import { metodosActivos } from '../lib/metodosPago.js';
import { textoDeCuotas } from '../lib/mediosCulqi.js';
import { fotoDeGaleria, avisoDeVariante } from '../lib/variantesFoto.js';

// La cámara de realidad aumentada pesa, y la mayoría de visitas no la abre.
// Se descarga sola la primera vez que alguien pulsa "Ver en mi pared", en
// vez de viajar en el paquete que descarga todo el que entra a la tienda.
const VerEnMiPared = lazyConRecarga(() => import('../components/VerEnMiPared.jsx'));


// Las especificaciones han llegado a guardarse de TRES formas distintas:
//  · objeto { Material: 'Madera' }            -> lo que guarda el panel
//  · lista  [{ label, value }]                -> como trabaja el formulario
//  · objeto { 0: {label, value}, 1: {...} }   -> una lista que se guardó mal
// La tercera es la que salía en la tienda como "[object Object]". En vez de
// perseguir cuál se guardó, se aceptan las tres y siempre se dibuja una lista.
function normalizarSpecs(specs) {
  const bruto = Array.isArray(specs) ? specs : specs && typeof specs === 'object' ? Object.entries(specs) : [];
  const filas = bruto.map((item) => {
    // De una lista: { label, value }
    if (!Array.isArray(item)) return { label: item?.label, value: item?.value };
    // De un objeto: [clave, valor]. El valor puede ser el texto... o el
    // renglón entero, si lo que se guardó era en realidad una lista.
    const [clave, valor] = item;
    if (valor && typeof valor === 'object') return { label: valor.label, value: valor.value };
    return { label: clave, value: valor };
  });
  return filas
    .filter((f) => f.label != null && String(f.label).trim() !== '')
    .map((f) => ({ label: String(f.label), value: String(f.value ?? '') }));
}

export default function ProductDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { colors, currencyFormatter, sizes, storeConfig, getProductById, loaded } = useCatalog();
  const product = getProductById(id);
  const { addItem } = useCart();

  const availableSizes = product ? sizes.filter((s) => product.sizePricing[s.id] != null) : [];

  // Se abre en la medida del enlace (?tamano=, p. ej. desde el filtro del
  // catálogo o un enlace mandado por WhatsApp); si no trae, en la última que
  // eligió el cliente; si este modelo no viene en ella, en la primera.
  const [searchParams, setSearchParams] = useSearchParams();
  const tamanoPedido = searchParams.get('tamano');
  const [sizeId, setSizeId] = useState(() =>
    medidaInicial({ pedida: tamanoPedido, recordada: medidaRecordada(), disponibles: availableSizes }) || tamanoPedido
  );

  // Elegir una medida la deja en la dirección (para que el enlace copiado o
  // compartido abra en ESA medida) y la recuerda para el siguiente modelo.
  function elegirMedida(id) {
    setSizeId(id);
    recordarMedida(id);
    const params = new URLSearchParams(searchParams);
    params.set('tamano', id);
    setSearchParams(params, { replace: true });
  }
  // Colores según el tamaño elegido: si ese tamaño tiene su propia lista
  // (colorsBySize) se usa esa; si no, la lista general del producto — una
  // cabecera King puede venir en menos colores que una de 1.5 plaza.
  const colorIdsForSize = product ? product.colorsBySize?.[sizeId] || product.availableColors : [];
  const availableColors = colors.filter((c) => colorIdsForSize.includes(c.id));
  // Colores de la SEGUNDA tela (el detalle: botones, panel, ribete). Si el
  // dueño no eligió una lista aparte se usan los mismos de la tela principal —
  // pero muchas veces el detalle viene en menos colores que el cuerpo.
  const colorIds2 = product?.availableColors2?.length ? product.availableColors2 : colorIdsForSize;
  const availableColors2 = colors.filter((c) => colorIds2.includes(c.id));

  const [colorId, setColorId] = useState(availableColors[0]?.id);
  // Segundo color: solo se usa si la foto tiene dos telas distintas (se
  // detecta sola al cargar la imagen — ver ProductImage/imagenRegiones).
  const [colorId2, setColorId2] = useState(availableColors[0]?.id);
  const [dosTelas, setDosTelas] = useState(false);
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [enMiPared, setEnMiPared] = useState(false); // ventana ampliada de la imagen
  const [activeIdx, setActiveIdx] = useState(0); // qué foto se ve en grande: 0 = la principal, 1+ = galería
  // El cliente aún no eligió color: se muestra la foto TAL CUAL la subiste (a
  // color, sin desaturar). Recién al tocar un color se aplica el teñido — así
  // la primera impresión nunca sale "plomo" por el filtro de desaturado.
  const [colorElegido, setColorElegido] = useState(false);
  const [descripcionAbierta, setDescripcionAbierta] = useState(false);
  // Altura de lo que va pegado arriba (franja de anuncio + cabecera): la foto
  // se pega justo debajo. Se mide el BLOQUE entero y se vuelve a medir si
  // cambia: la franja aparece cuando llega el catálogo, después de montar la
  // ficha, y con solo la cabecera la foto quedaba tapada 36 px (17/12/2026).
  const [alturaCabecera, setAlturaCabecera] = useState(64);
  useEffect(() => {
    const bloque = document.querySelector('header')?.parentElement;
    if (!bloque) return undefined;
    const medir = () => setAlturaCabecera(bloque.offsetHeight || 64);
    medir();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const obs = new ResizeObserver(medir);
    obs.observe(bloque);
    return () => obs.disconnect();
  }, []);


  // Al entrar a OTRO producto (ej. desde "También te puede interesar") sin que
  // el componente se remonte, se reinicia la vista para no arrastrar el estado
  // del producto anterior (una foto de galería que no existe aquí, etc.).
  useEffect(() => {
    setActiveIdx(0);
    setColorElegido(false);
  }, [id]);

  // Elegir un color, dentro o fuera de la ventana ampliada, cuenta como "el
  // cliente ya eligió" — a partir de ahí la imagen se pinta.
  function elegirColor(idSel) {
    setColorId(idSel);
    setColorElegido(true);
  }
  function elegirColor2(idSel) {
    setColorId2(idSel);
    setColorElegido(true);
  }

  // Opciones del producto (ej. brazos, tipo de patas, tipo de botón).
  // Arranca con el primer valor de cada grupo ya elegido.
  const gruposOpciones = useMemo(
    () => (Array.isArray(product?.opciones) ? product.opciones : []),
    [product]
  );
  const [opcionesTocadas, setOpcionesTocadas] = useState(() =>
    Object.fromEntries(
      (Array.isArray(product?.opciones) ? product.opciones : [])
        .filter((g) => g.valores?.length)
        .map((g) => [g.id, g.valores[0].id])
    )
  );

  // Un valor puede IMPONER el de otro grupo. La cabecera aérea no lleva
  // laterales: son las piezas que la apoyan en el pedestal, así que colgada no
  // existen. Sin esto se podía pedir "Aérea + Con laterales", que no se
  // fabrica, y el pedido llegaba con dos cosas que se contradicen.
  //
  // La regla vive en el catálogo (valor.fuerza), no aquí: esta página no tiene
  // por qué saber qué es "aérea", y el día que cambie se cambia en los datos.
  const { valores: opciones, forzados } = useMemo(() => {
    const impuestos = {};
    for (const g of gruposOpciones) {
      const v = (g.valores || []).find((x) => x.id === opcionesTocadas[g.id]);
      if (v?.fuerza) Object.assign(impuestos, v.fuerza);
    }
    return { valores: { ...opcionesTocadas, ...impuestos }, forzados: impuestos };
  }, [gruposOpciones, opcionesTocadas]);
  const setOpciones = setOpcionesTocadas;

  // Identifica la lista de colores disponible. Cambia tanto al elegir otro
  // tamaño como cuando el catálogo termina de cargar (llega async), así que
  // sirve para corregir el color en ambos casos.
  const colorKey = `${availableColors.map((c) => c.id).join(',')}|${availableColors2.map((c) => c.id).join(',')}`;
  // El tamaño también puede quedar sin elegir si al montar el catálogo aún no
  // había cargado — este key detecta cuándo aparecen los tamaños.
  const sizeKey = availableSizes.map((s) => s.id).join(',');

  // Corrige la selección cuando el color/tamaño elegido no está en la lista
  // vigente (color que no aplica al nuevo tamaño, o valores que quedaron sin
  // fijar porque el catálogo cargó después del primer render).
  useEffect(() => {
    if (availableSizes.length && !availableSizes.some((s) => s.id === sizeId)) {
      setSizeId(medidaInicial({ pedida: tamanoPedido, recordada: medidaRecordada(), disponibles: availableSizes }));
    }
    if (availableColors.length && !availableColors.some((c) => c.id === colorId)) {
      setColorId(availableColors[0].id);
    }
    if (availableColors2.length && !availableColors2.some((c) => c.id === colorId2)) {
      setColorId2(availableColors2[0].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sizeKey, colorKey]);

  // Para pintar: si el estado aún no se corrigió (justo tras cargar), se usa el
  // primer color disponible como respaldo, así la imagen nunca sale sin color.
  const selectedColor = colors.find((c) => c.id === colorId) || availableColors[0];
  const selectedColor2 = colors.find((c) => c.id === colorId2) || availableColors2[0];
  const priceInfo = useMemo(
    () => (product ? getUnitPrice(product, sizeId, opciones) : null),
    [product, sizeId, opciones]
  );
  const unitPrice = priceInfo?.unitPrice ?? 0;
  // Sin color elegido todavía no se nombra ninguno: el mensaje diría un color
  // que el cliente no escogió.
  const enlaceLinkDePago =
    product && unitPrice > 0 && metodosActivos(storeConfig.paymentMethods).linkPago
      ? enlaceWhatsApp(
          whatsappDelNegocio(storeConfig),
          mensajePedirLink({
            producto: product.name,
            medida: availableSizes.length > 1 ? sizes.find((s) => s.id === sizeId)?.label : undefined,
            color: colorElegido ? selectedColor?.label : undefined,
            color2: colorElegido && dosTelas ? selectedColor2?.label : undefined,
            opciones: (priceInfo?.detalle || []).map((d) => `${d.grupoLabel}: ${d.valorLabel}`),
            cantidad: qty,
            total: unitPrice * qty,
          })
        )
      : null;
  // Imagen según color y tamaño: foto propia del color, si no la del tamaño,
  // si no la imagen base teñida (ver resolveProductImage).
  const img = product ? resolveProductImage(product, selectedColor?.id, sizeId) : null;

  // Título, descripción y datos estructurados de ESTA ficha. Sin esto, en
  // Google y en los marcadores la MILÁN y la VIENA se veían con el mismo
  // título genérico, y Google no tenía forma de saber que son productos con
  // precio.
  // Un producto sin ninguna medida con precio daría Infinity, y el título
  // acabaría diciendo "desde S/ Infinity". Por eso el 0 de reserva.
  const preciosDelProducto = product
    ? availableSizes.map((s) => product.sizePricing[s.id]).filter((n) => n > 0)
    : [];
  const precioDesde = preciosDelProducto.length ? Math.min(...preciosDelProducto) : 0;

  const datosProducto = useMemo(
    () =>
      product
        ? datosDeProducto({
            producto: product,
            precios: availableSizes.map((s) => ({ precio: product.sizePricing[s.id] })),
            imagen: img?.src,
            storeConfig,
          })
        : null,
    [product, availableSizes, img?.src, storeConfig]
  );

  useMeta({
    // "desde" es el precio de la medida MÁS BARATA, no el de la que esté
    // seleccionada: si no, el título cambiaría al tocar los botones de medida
    // y en Google aparecería el precio de la King como si fuera el de entrada.
    titulo: product
      ? `${product.name}${precioDesde > 0 ? ` — desde S/ ${precioDesde}` : ''}`
      : undefined,
    descripcion: product?.shortDescription,
    imagen: img?.src,
    datos: datosProducto,
  });

  // Todas las "vistas" del modelo: la principal (cambia de color) + las fotos
  // de galería que el dueño haya subido — algunas pueden también cambiar de
  // color (otro ángulo del mismo mueble), otras se muestran tal cual.
  const vistas = product
    ? [
        { url: img.src, tintable: img.tintable },
        ...(Array.isArray(product.gallery)
          ? product.gallery.map((item) => fotoDeGaleria(item, sizeId, opciones))
          : []),
      ]
    : [];
  // Si la foto principal cambia (porque el cliente eligió otro tamaño, o un
  // color con foto propia), se vuelve a ella. Si no, el cliente que estaba
  // mirando una foto de galería seguía viéndola mientras la medida de al lado
  // ya decía otra cosa: la ficha decía "King, llega en 2 piezas" y la foto
  // mostraba una tarima de una sola pieza.
  // Excepción: las fotos que YA siguen al tamaño (las fichas de medidas) no
  // hacen saltar de vuelta — al contrario, si el cliente está comparando la
  // ficha de 2 Plazas con la King, lo que quiere es ver la ficha cambiar.
  const urlPrincipal = img?.src;
  useEffect(() => {
    setActiveIdx((idx) => {
      if (idx === 0) return 0;
      const foto = product?.gallery?.[idx - 1];
      return foto && typeof foto === 'object' && foto.porTamano ? idx : 0;
    });
  }, [urlPrincipal, product]);

  const vistaActiva = vistas[activeIdx] || vistas[0];
  // Pasar de foto con el dedo o con las flechas (dueño, 20/12/2026).
  const pasarFoto = (paso) => setActiveIdx((i) => siguienteIndice(i, paso, vistas.length));
  const deslizarFoto = useDeslizarFotos(pasarFoto);
  // Las especificaciones, con las líneas que dependen de lo que el cliente
  // acaba de elegir ya sustituidas.
  //
  // POR QUÉ: la ficha decía "Sin instalación: se sobrepone a la pared", que es
  // verdad de la versión CON PEDESTAL. La aérea va fijada a la pared y esa
  // instalación la tienda no la hace, así que quien elegía "Aérea" leía que no
  // tenía que instalar nada y recibía una cabecera que no podía colgar.
  //
  // El texto de recambio va en la propia opción (valor.specs), se escribe desde
  // el panel y vale para cualquier línea de la ficha, no solo Instalación.
  const specs = useMemo(() => {
    const base = normalizarSpecs(product?.specs);
    const cambios = {};
    for (const g of gruposOpciones) {
      const v = (g.valores || []).find((x) => x.id === opciones[g.id]);
      if (v?.specs) Object.assign(cambios, v.specs);
    }
    // La línea «Entrega» se escribió a mano en cada producto con la regla vieja
    // («hoy mismo si pides hasta las 8 a. m.», también en la tarima, que tiene
    // otra). El plazo real ya sale arriba, calculado con la regla de su tipo
    // (src/lib/entrega.js): no se repite con un texto que puede contradecirlo.
    return base
      .filter((s) => !/^entrega$/i.test(String(s.label || '').trim()))
      .map((s) => (cambios[s.label] ? { ...s, value: cambios[s.label] } : s));
  }, [product, gruposOpciones, opciones]);

  // Las decisiones del cliente, numeradas. Con tamaño, 21 colores, un segundo
  // color y las opciones de tela y laterales, la ficha era una lista larga sin
  // orden aparente: numerarlas dice de un vistazo cuántas cosas hay que elegir
  // y cuántas faltan. Se calcula aquí porque las secciones aparecen y
  // desaparecen (el segundo color solo si la foto tiene dos telas).
  const pasos = [];
  if (availableSizes.length) pasos.push('tamano');
  if (availableColors.length) pasos.push('color');
  if (dosTelas && availableColors2.length) pasos.push('color2');
  // Un grupo con UNA sola opción (hoy la tela: solo terciopelo) no es una
  // decisión: no se enseña como paso (dueño, 28/11/2026). Igual viaja en el
  // pedido, porque arranca elegido (opcionesTocadas). Con dos o más, vuelve.
  const gruposVisibles = gruposOpciones.filter((g) => (g.valores || []).length > 1);
  gruposVisibles.forEach((g) => pasos.push(`op:${g.id}`));
  const numeroDe = (clave) => pasos.indexOf(clave) + 1;
  // Corrección manual de "qué parte cambia de color", si el dueño la hizo para
  // ESTA foto (se guarda por dirección de foto, así cada ángulo tiene la suya).
  const zonasManual = vistaActiva ? product?.zonasFoto?.[vistaActiva.url] : undefined;
  // Medida visible sobre la imagen: la propia de este producto para el tamaño
  // elegido, o la general del tamaño si no la personalizó.
  const tamanoElegido = availableSizes.find((s) => s.id === sizeId);
  const medidaActual = tamanoElegido ? (product?.sizeDims?.[tamanoElegido.id] || tamanoElegido.dims) : null;
  // ¿La foto que se está viendo es de OTRA medida? Solo cuenta si el cliente
  // está mirando la foto principal (en una ficha de medidas o una foto de
  // ambiente el aviso no viene a cuento) y hay más de una medida donde elegir.
  const fotoDeOtraMedida =
    activeIdx === 0 &&
    availableSizes.length > 1 &&
    !product?.colorImages?.[selectedColor?.id] &&
    !product?.sizeImages?.[sizeId];
  // Aviso de la variante elegida (la cabecera aérea es otro mueble, no el mismo
  // en otra posición). Se muestra siempre que esté elegida, se esté mirando la
  // foto que se esté mirando.
  const avisoVariante = avisoDeVariante(product, opciones);

  // Los productos creados desde el panel solo existen en la base de datos, así
  // que en el primer render (antes de que responda /api/catalog) todavía no
  // están. Sin esta espera, un enlace recién compartido mostraba "Producto no
  // encontrado" durante un instante.
  if (!product && !loaded) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-16 text-center">
        <p className="text-neutral-500">Cargando producto…</p>
      </main>
    );
  }

  if (!product) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-16 text-center">
        <p>Producto no encontrado.</p>
        <Link to="/tienda" className="mt-4 inline-block underline">Volver al catálogo</Link>
      </main>
    );
  }

  // El producto oculto con el que se cobra un plan de servicio no tiene ficha
  // propia: esta página habla de tamaños, telas y «ver en mi pared». Quien
  // llegue aquí (por un enlace del carrito, por ejemplo) va a su sitio.
  if (product.esServicio) return <Navigate to="/servicios" replace />;

  // Mueble personalizado (src/lib/cotizar.js): sin ninguna medida con precio
  // no se muestra precio ni se deja comprar; se cotiza por WhatsApp.
  const soloCotizar = soloSeCotiza(product);

  function handleAddToCart() {
    // Se guarda la imagen ya resuelta para el color elegido, así el carrito
    // muestra la foto correcta (propia del color o base teñida).
    const item = {
      productId: product.id,
      productName: product.name,
      baseImage: img.src,
      tintable: img.tintable,
      sizeId,
      // Se usa el color efectivo (con respaldo) por si el estado aún no se
      // corrigió tras la carga async del catálogo.
      colorId: selectedColor?.id,
      // Solo se guarda el segundo color si la foto realmente tiene dos telas.
      colorId2: dosTelas ? selectedColor2?.id : undefined,
      opciones,
      // Detalle legible ("Brazos: Con brazos") para mostrarlo en el carrito
      // sin tener que volver a buscarlo en el catálogo.
      opcionesDetalle: priceInfo?.detalle || [],
      qty,
      unitPrice,
    };
    addItem(item);
    trackAddToCart(item);
    setAdded(true);
    setTimeout(() => setAdded(false), 2000);
  }

  const reglaDeEsteProducto = reglaDelPedido(reglasDeEntrega(storeConfig), [tipoDeEntrega(product)]);

  // «Ver en mi pared» y «Compartir»: el mismo bloque en dos sitios según la
  // pantalla (ver más abajo).
  const extrasDeLaFoto = (
    <>
      {/* La duda que frena una compra de mueble es "¿me quedará bien?".
          Esto la responde: la cámara del celular con el mueble encima. */}
      <button
        type="button"
        onClick={() => setEnMiPared(true)}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border-2 border-ink px-4 py-3 text-sm font-semibold transition hover:bg-neutral-50"
      >
        📷 Ver en mi pared
        <span className="text-xs font-normal text-neutral-500">— con la cámara</span>
      </button>
      {/* Compartir va junto a la foto: es donde el cliente decide "esto se
          lo mando a mi esposa", no al final de la página. */}
      <BotonCompartir nombre={product.name} precio={soloCotizar ? 'hecho a tu medida' : currencyFormatter.format(unitPrice)} className="mt-2" />
    </>
  );

  function handleBuyNow() {
    handleAddToCart();
    navigate('/carrito');
  }

  return (
    // pb-28 en el celular: deja sitio a la barra fija de compra de abajo.
    <main className="mx-auto max-w-6xl px-4 pb-28 pt-5 sm:pt-10 lg:pb-10">
      {product.oculto && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800">
          👁️ Vista previa — este producto está <strong>oculto</strong> y no aparece en la tienda. Para publicarlo, ponlo en «Mostrar» desde el panel.
        </div>
      )}
      {/* Vuelve a la categoría de la que vino, no a la portada: así el cliente
          no pierde el filtro que traía. */}
      <Link
        to={product.category ? `/tienda?categoria=${product.category}` : '/tienda'}
        className="text-sm text-neutral-500 hover:text-ink"
      >
        ← Volver al catálogo
      </Link>

      {/* En el celular la foto grande se queda fija arriba mientras se baja a
          elegir tamaño, color y tela (pedido del dueño, 27/11/2026: el cambio
          de color no se veía). Para que pueda quedarse pegada toda la página,
          la columna de la foto se «deshace» en el celular (contents) y la foto
          pasa a ser hija directa de la rejilla. En la computadora, como antes. */}
      <div className="mt-3 grid grid-cols-1 sm:mt-6 lg:grid-cols-2 lg:gap-10">
        <div className="contents lg:block">
          {/* Un personalizado no: con el teclado abierto para escribir las
              medidas, la foto fija tapaba medio formulario (08/12/2026). */}
          <div
            className={`${soloCotizar ? '' : 'sticky'} z-10 self-start bg-white pb-2 lg:static lg:pb-0`}
            style={soloCotizar ? undefined : { top: alturaCabecera }}
          >
          {/* El botón "Ver en grande" existe siempre, tiña la foto o no —
              solo cambia lo que hay ADENTRO (repintable o tal cual). */}
          <div className="group/foto relative" {...(vistas.length > 1 ? deslizarFoto : {})}>
          <button
            type="button"
            onClick={() => setZoom(true)}
            className="group relative block w-full cursor-zoom-in"
            aria-label="Ver la imagen en grande"
          >
            {vistaActiva.tintable ? (
              <ProductImage
                baseImage={vistaActiva.url}
                colorHex={selectedColor?.hex}
                colorHex2={selectedColor2?.hex}
                // Solo la foto PRINCIPAL decide si el mueble tiene dos telas;
                // las demás vistas usan ese mismo resultado, para que el
                // segundo selector no aparezca/desaparezca al cambiar de foto.
                onDosTelas={activeIdx === 0 ? setDosTelas : undefined}
                alt={product.name}
                className="aspect-[4/3] w-full rounded-xl"
                tintable
                mostrarColor={colorElegido}
                zonasManual={zonasManual}
                invertirTelas={product.invertirTelas}
              />
            ) : (
              <img loading="lazy" decoding="async"
                src={vistaActiva.url}
                alt={product.name}
                className="aspect-[4/3] w-full rounded-xl object-cover"
              />
            )}
            {medidaActual && (
              // Con tope de ancho: en el celular la medida larga se montaba
              // sobre «Ver en grande» y no se leía ninguna de las dos.
              <span className="pointer-events-none absolute bottom-3 left-3 max-w-[calc(100%-1.5rem)] truncate rounded-full bg-white/90 px-3 py-1 text-xs font-medium text-neutral-700 shadow-sm sm:max-w-[calc(100%-10rem)]">
                📐 {medidaActual}
              </span>
            )}
            {/* En el celular sobra el icono (el dueño lo veía innecesario): al
                tocar la foto se sigue abriendo en grande, que hace falta para
                leer las fichas de medidas. */}
            <span className="pointer-events-none absolute bottom-3 right-3 hidden rounded-full bg-white/90 px-3 py-1 text-xs font-medium text-neutral-700 shadow-sm sm:inline">
              🔍 Ver en grande
            </span>
          </button>
          {vistas.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => pasarFoto(-1)}
                aria-label="Foto anterior"
                className="absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-xl text-neutral-700 shadow transition hover:bg-white sm:opacity-0 sm:group-hover/foto:opacity-100"
              >
                ‹
              </button>
              <button
                type="button"
                onClick={() => pasarFoto(1)}
                aria-label="Foto siguiente"
                className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-xl text-neutral-700 shadow transition hover:bg-white sm:opacity-0 sm:group-hover/foto:opacity-100"
              >
                ›
              </button>
            </>
          )}
          </div>
          </div>

          {/* No hay foto de cada modelo en cada medida (son 34 modelos por 4
              medidas). Cuando falta la de la medida elegida se muestra la que
              hay, y el cliente ve que cambia el precio pero no la foto: parece
              que la web no le hizo caso. Esta línea lo dice y lo manda a la
              ficha, que sí es la de su medida. */}
          {(fotoDeOtraMedida || avisoVariante) && (
            <div className="mt-2 space-y-1.5 rounded-lg bg-neutral-50 px-3 py-2 text-xs text-neutral-500">
              {/* El de la variante va primero: cambia QUÉ mueble es, no solo
                  de qué medida es la foto. */}
              {avisoVariante && <p>⚠️ {avisoVariante}</p>}
              {fotoDeOtraMedida && (
                <p>
                  La foto es <strong className="font-medium text-neutral-600">referencial</strong>:
                  es este mismo modelo, fotografiado en otra medida. Las medidas exactas de{' '}
                  {tamanoElegido?.label} están en la ficha de medidas, aquí abajo.
                </p>
              )}
            </div>
          )}

          {/* En la computadora van bajo la foto. En el celular empujaban el
              nombre y el precio dos pantallas hacia abajo (revisión de
              experiencia, 27/11/2026): allí salen después de los botones de
              compra, en la otra columna. */}
          <div className="hidden lg:block">{extrasDeLaFoto}</div>

          {/* Miniaturas: la principal (cambia de color) + las fotos de galería
              (algunas también cambian de color, otras se ven tal cual). */}
          {vistas.length > 1 && (
            <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
              {vistas.map((v, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setActiveIdx(i)}
                  className={`relative shrink-0 overflow-hidden rounded-lg border ${activeIdx === i ? 'border-ink ring-2 ring-ink' : 'border-neutral-200'}`}
                  title={i === 0 ? 'Foto principal' : v.tintable ? 'Esta foto también cambia de color' : 'Foto adicional'}
                >
                  <img loading="lazy" decoding="async" src={v.url} alt="" className="h-16 w-16 object-cover" />
                  {v.tintable && (
                    <span className="absolute bottom-0.5 right-0.5 rounded-full bg-white/90 px-1 text-[9px]">🎨</span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="mt-6 lg:mt-0">
          <h1 className="text-2xl font-semibold tracking-tight">{product.name}</h1>
          {/* Una línea y «Ver más»: en el celular la descripción ocupaba media
              pantalla antes del precio (pedido del dueño, 28/11/2026). */}
          {product.shortDescription && (
            <div className="mt-2 text-neutral-500">
              <p className={descripcionAbierta ? '' : 'line-clamp-1'}>{product.shortDescription}</p>
              {product.shortDescription.length > 45 && (
                <button
                  type="button"
                  onClick={() => setDescripcionAbierta((v) => !v)}
                  className="mt-1 text-sm font-medium text-neutral-700 underline"
                >
                  {descripcionAbierta ? 'Ver menos' : 'Ver más'}
                </button>
              )}
            </div>
          )}
          {soloCotizar ? (
            <p className="mt-4 text-lg font-semibold">Precio según tu medida</p>
          ) : (
          <div className="mt-4 flex items-baseline gap-2">
            <p className="text-xl font-semibold">{currencyFormatter.format(unitPrice)}</p>
            {priceInfo?.discountPercent > 0 && (
              <>
                {/* El tachado incluye los recargos de opciones, para comparar
                    manzanas con manzanas contra el precio final de arriba. */}
                <p className="text-sm text-neutral-400 line-through">
                  {currencyFormatter.format(priceInfo.original + priceInfo.extra)}
                </p>
                <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-600">
                  -{priceInfo.discountPercent}%
                </span>
              </>
            )}
          </div>
          )}
          {/* Cuotas referenciales (informativo, no cobra en cuotas). */}
          {!soloCotizar && storeConfig.cuotasNumero > 1 && unitPrice > 0 && (
            <p className="mt-1 text-sm text-neutral-500">
              o {storeConfig.cuotasNumero} cuotas de{' '}
              <span className="font-medium text-neutral-700">
                {currencyFormatter.format(unitPrice / storeConfig.cuotasNumero)}
              </span>
              {storeConfig.cuotasTexto ? ` ${storeConfig.cuotasTexto}` : ''}
            </p>
          )}

          {!soloCotizar && textoDeCuotas(metodosActivos(storeConfig.paymentMethods).culqi, unitPrice) && (
            <p className="mt-1 text-sm text-emerald-700">
              💳 {textoDeCuotas(metodosActivos(storeConfig.paymentMethods).culqi, unitPrice)}
            </p>
          )}

          {availableSizes.length > 0 && (
          <div className="mt-5">
            <p className="mb-2 text-sm font-medium text-neutral-700">
              <Paso n={numeroDe('tamano')} /> Tamaño
            </p>
            {/* En rejilla y no "en fila que se va cortando": con las medidas
                dentro, cada botón salía de un ancho (219, 219, 278, 281 px) y
                quedaban tres filas desiguales, que es lo que hacía ver la
                página cargada. Todos iguales se leen de un vistazo. */}
            <div className="grid grid-cols-2 gap-2">
              {availableSizes.map((s) => (
                <button
                  key={s.id}
                  onClick={() => elegirMedida(s.id)}
                  className={`rounded-lg border px-3 py-2 text-left text-sm transition ${
                    sizeId === s.id
                      ? 'border-ink bg-ink text-white'
                      : 'border-neutral-300 hover:border-neutral-500'
                  }`}
                >
                  <span className="block font-medium">{s.label}</span>
                  <span className="block text-xs opacity-70">{product.sizeDims?.[s.id] || s.dims}</span>
                </button>
              ))}
            </div>
          </div>
          )}

          {availableColors.length > 0 && (
            <div className="mt-5">
              <ColorPicker
                colors={availableColors}
                selectedId={colorElegido ? colorId : null}
                onSelect={elegirColor}
                titulo={<><Paso n={numeroDe('color')} /> {dosTelas ? 'Color principal' : 'Color'}</>}
                aviso={dosTelas ? undefined : storeConfig.avisoColor}
              />
            </div>
          )}

          {/* Segundo selector: aparece solo si la foto tiene dos telas. */}
          {dosTelas && availableColors2.length > 0 && (
            <div className="mt-5">
              <ColorPicker
                colors={availableColors2}
                selectedId={colorElegido ? colorId2 : null}
                onSelect={elegirColor2}
                titulo={<><Paso n={numeroDe('color2')} /> Color del detalle</>}
                aviso={storeConfig.avisoColor}
              />
            </div>
          )}

          {/* Opciones del producto: brazos, tipo de patas, tipo de botón... */}
          {/* Un personalizado no muestra recargos: el detalle va en la cotización. */}
          {!soloCotizar && gruposVisibles.map((g) => {
            // Grupo impuesto por otra elección (ej. al pedirla aérea, "sin
            // laterales" deja de ser una decisión). Se muestra igual, pero
            // bloqueado y diciendo por qué: esconderlo daría la sensación de
            // que la web se comió una opción.
            const impuesto = Object.prototype.hasOwnProperty.call(forzados, g.id);
            const quienLoImpone = impuesto
              ? gruposOpciones
                  .flatMap((otro) => (otro.valores || []).map((v) => ({ otro, v })))
                  .find(({ otro, v }) => v.fuerza?.[g.id] && opciones[otro.id] === v.id)
              : null;
            return (
            <div key={g.id} className="mt-5">
              <p className="mb-2 text-sm font-medium text-neutral-700">
                <Paso n={numeroDe(`op:${g.id}`)} /> {g.label}
                {impuesto && quienLoImpone && (
                  <span className="ml-2 font-normal text-neutral-400">
                    — lo define «{quienLoImpone.v.label}»
                  </span>
                )}
              </p>
              {/* Las que llevan foto van en rejilla de tres, todas del mismo
                  tamaño; las de solo texto siguen en fila. Antes las de foto
                  eran tarjetas sueltas de 112 × 144 px que rompían el ritmo de
                  la columna. */}
              <div
                className={
                  (g.valores || []).some((v) => v.img)
                    ? 'grid max-w-sm grid-cols-3 gap-2'
                    : 'flex flex-wrap gap-2'
                }
              >
                {(g.valores || []).map((v) => {
                  const activo = opciones[g.id] === v.id;
                  const extra = Math.max(Number(v.precioExtra) || 0, 0);
                  return (
                    <button
                      key={v.id}
                      disabled={impuesto}
                      onClick={() => setOpciones((prev) => ({ ...prev, [g.id]: v.id }))}
                      className={`overflow-hidden rounded-lg border text-sm transition ${
                        impuesto && !activo ? 'cursor-not-allowed opacity-40' : ''
                      } ${
                        v.img
                          ? activo
                            ? 'border-ink ring-2 ring-ink'
                            : 'border-neutral-300 hover:border-neutral-500'
                          : `px-3 py-2 ${activo ? 'border-ink bg-ink text-white' : 'border-neutral-300 hover:border-neutral-500'}`
                      }`}
                    >
                      {/* Si la opción tiene foto (tipo de botón, modelo de pata),
                          se muestra para que el cliente vea de qué se trata. */}
                      {/* Si la foto no existe (se apuntó en el panel pero nunca se
                          subió), se quita: en la tienda publicada las tres patas
                          de la Tarima Clásica salían con el ícono de imagen rota. */}
                      {v.img && (
                        <img loading="lazy" decoding="async"
                          src={v.img}
                          alt=""
                          onError={(e) => { e.currentTarget.style.display = 'none'; }}
                          className="aspect-square w-full bg-neutral-50 object-contain"
                        />
                      )}
                      <span className={v.img ? `block px-2 py-1.5 text-xs ${activo ? 'bg-ink text-white' : ''}` : 'block'}>
                        <span className="block font-medium">{v.label}</span>
                        {extra > 0 && (
                          <span className="block text-xs opacity-70">+{currencyFormatter.format(extra)}</span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>

            </div>
            );
          })}

          {soloCotizar ? (
            <CotizarMedida producto={product} color={colorElegido ? selectedColor?.label : undefined} whatsapp={storeConfig.whatsapp} />
          ) : (
          <>
          <div className="mt-5 flex items-center gap-3">
            <p className="text-sm font-medium text-neutral-700">Cantidad</p>
            <div className="flex items-center rounded-lg border border-neutral-300">
              <button
                className="px-3 py-1 text-lg"
                onClick={() => setQty((q) => Math.max(1, q - 1))}
              >
                −
              </button>
              <span className="w-8 text-center">{qty}</span>
              <button className="px-3 py-1 text-lg" onClick={() => setQty((q) => q + 1)}>
                +
              </button>
            </div>
          </div>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <button
              onClick={handleAddToCart}
              className="flex-1 rounded-lg border border-ink px-6 py-3 text-sm font-medium transition hover:bg-neutral-100"
            >
              {added ? 'Añadido ✓' : 'Añadir al carrito'}
            </button>
            <button
              onClick={handleBuyNow}
              className="flex-1 rounded-lg bg-ink px-6 py-3 text-sm font-medium text-white transition hover:bg-neutral-800"
            >
              Comprar ahora
            </button>
          </div>
          {/* Pedir el link de pago por WhatsApp con todo lo elegido ya escrito
              (dueño, 17/12/2026: lo crea en su Culqi Full). Solo si el método
              está encendido en Panel → Pagos y hay número de WhatsApp. */}
          {enlaceLinkDePago && (
            <a
              href={enlaceLinkDePago}
              target="_blank"
              rel="noreferrer"
              className="mt-3 flex items-center justify-center gap-2 rounded-lg border border-[#25D366] px-6 py-3 text-sm font-medium text-[#128C4A] transition hover:bg-[#25D366]/10"
            >
              🔗 Pedir link de pago por WhatsApp
            </a>
          )}
          {seCotiza(product) && (
            <CotizarMedida producto={product} color={colorElegido ? selectedColor?.label : undefined} whatsapp={storeConfig.whatsapp} abierto={false} />
          )}
          </>
          )}

          {/* En el celular, «Ver en mi pared» justo bajo los botones de compra:
              es la última duda antes de comprar (dueño, 28/11/2026). */}
          <div className="lg:hidden">{extrasDeLaFoto}</div>

          {/* Una línea a la vista y el detalle en un desplegable: el texto
              entero eran siete líneas en el celular (dueño, 28/11/2026). Las
              dos salen de la MISMA regla (src/lib/entrega.js). */}
          <details className="group mt-4 rounded-lg bg-neutral-100 px-4 py-3 text-sm text-neutral-600">
            <summary className="flex cursor-pointer list-none items-start justify-between gap-3">
              <span>
                🚚 {product.enStock ? 'En stock: entrega inmediata.' : resumenDePlazo(reglaDeEsteProducto)}
              </span>
              <span className="shrink-0 text-xs font-medium text-neutral-700 underline group-open:hidden">Ver detalles</span>
              <span className="hidden shrink-0 text-xs font-medium text-neutral-700 underline group-open:inline">Ocultar</span>
            </summary>
            <p className="mt-2">
              {product.enStock ? 'En stock: entrega inmediata.' : 'Fabricado a pedido.'} {textoDePlazo(reglaDeEsteProducto)} Al
              pagar eliges la fecha y el rango de horario que te acomode.
            </p>
          </details>


          {/* Barra fija de compra en el celular (revisión de experiencia,
              27/11/2026): el botón de comprar quedaba a cuatro pantallas de la
              foto. Enseña el precio de lo elegido y añade al carrito sin
              tener que bajar. En la computadora no hace falta. */}
          <div className="fixed inset-x-0 bottom-0 z-20 border-t border-neutral-200 bg-white/95 px-4 py-3 shadow-[0_-4px_16px_rgba(0,0,0,0.06)] backdrop-blur lg:hidden">
            <div className="mx-auto flex max-w-6xl items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs text-neutral-500">
                  {product.name}
                  {tamanoElegido?.label ? ` · ${tamanoElegido.label}` : ''}
                </p>
                {colorElegido && selectedColor?.label && (
                  <p className="truncate text-xs text-neutral-500">Color: {selectedColor.label}</p>
                )}
                <p className="text-base font-semibold">{soloCotizar ? 'Precio según tu medida' : currencyFormatter.format(unitPrice * qty)}</p>
              </div>
              {soloCotizar ? (
                <a
                  href="#cotizar"
                  className="rounded-lg bg-ink px-5 py-3 text-sm font-medium text-white transition hover:bg-neutral-800"
                >
                  Cotizar mi medida
                </a>
              ) : (
              <button
                type="button"
                onClick={handleAddToCart}
                className="rounded-lg bg-ink px-5 py-3 text-sm font-medium text-white transition hover:bg-neutral-800"
              >
                {added ? 'Añadido ✓' : 'Añadir al carrito'}
              </button>
              )}
            </div>
          </div>

          {specs.length > 0 && (
            // Plegadas: son datos de consulta, no hacen falta para comprar.
            <details className="group mt-10">
              <summary className="mb-3 flex cursor-pointer list-none items-center justify-between rounded-lg border border-neutral-200 px-4 py-3 text-sm font-medium text-neutral-700">
                <h2>Especificaciones</h2>
                <span className="text-neutral-400 transition group-open:rotate-180">▾</span>
              </summary>
              <dl className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 text-sm">
                {specs.map((s) => (
                  <div key={s.label} className="flex justify-between gap-4 px-4 py-2.5">
                    <dt className="shrink-0 text-neutral-500">{s.label}</dt>
                    <dd className="text-right font-medium">{s.value}</dd>
                  </div>
                ))}
              </dl>
            </details>
          )}
        </div>
      </div>

      <RecommendedProducts
        excludeIds={[product.id]}
        excludeCategories={[product.category]}
        title="Completa tu dormitorio"
      />

      <ReviewsSection productId={product.id} />

      {/* Solo se monta al abrirla. Si estuviera siempre puesta (aunque sea
          devolviendo nada), su código se descargaría igualmente al entrar a
          la ficha, y entonces diferirlo no habría servido de nada. */}
      {enMiPared && (
        // Si la cámara no se puede cargar, no se abre; la ficha sigue en pie.
        <ErrorBoundary silencioso>
          <Suspense fallback={null}>
            <VerEnMiPared
              abierto={enMiPared}
              onCerrar={() => setEnMiPared(false)}
              imagenSrc={vistaActiva.url}
              colorHex={selectedColor?.hex}
              tintable={vistaActiva.tintable}
              nombre={product.name}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      <ProductZoomModal
        open={zoom}
        onClose={() => setZoom(false)}
        img={{ src: vistaActiva.url, tintable: vistaActiva.tintable }}
        onPasar={vistas.length > 1 ? pasarFoto : undefined}
        posicion={vistas.length > 1 ? `${activeIdx + 1} / ${vistas.length}` : ''}
        selectedColor={selectedColor}
        selectedColor2={selectedColor2}
        availableColors={availableColors}
        availableColors2={availableColors2}
        zonasManual={zonasManual}
        invertirTelas={product.invertirTelas}
        colorId={colorId}
        colorId2={colorId2}
        onSelectColor={elegirColor}
        onSelectColor2={elegirColor2}
        dosTelas={dosTelas}
        setDosTelas={activeIdx === 0 ? setDosTelas : undefined}
        aviso={storeConfig.avisoColor}
        productName={product.name}
        mostrarColor={colorElegido}
      />
    </main>
  );
}

// Numerito delante de cada cosa que hay que elegir. No se dibuja si el paso no
// existe (n = 0), para no sacar un "0" suelto si alguna sección desaparece.
function Paso({ n }) {
  if (!n) return null;
  return (
    <span className="mr-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-neutral-200 text-[11px] font-semibold text-neutral-600">
      {n}
    </span>
  );
}

export function Stars({ n, size = 'text-base' }) {
  return (
    <span className={`${size} leading-none`} aria-label={`${n} de 5 estrellas`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={i <= n ? 'text-amber-500' : 'text-neutral-300'}>★</span>
      ))}
    </span>
  );
}

// Reseñas del producto: promedio, lista de comentarios y formulario con estrellas.
function ReviewsSection({ productId }) {
  const location = useLocation();
  // Plegadas, salvo si se llega con el enlace #opiniones (para pedir una opinión).
  const [abrirOpiniones, setAbrirOpiniones] = useState(() => typeof window !== 'undefined' && window.location.hash === '#opiniones');
  // Si se llegó con "#opiniones", bajar hasta aquí.
  //
  // POR QUÉ HACE FALTA ESCRIBIRLO: normalmente el navegador salta solo al
  // trozo que dice la dirección, pero esta tienda arma la página DESPUÉS de
  // cargarse, así que cuando el navegador busca "#opiniones" todavía no
  // existe, no encuentra nada y se queda arriba del todo.
  //
  // Importa porque esa dirección es justo la que el dueño le manda por
  // WhatsApp a quien ya recibió su mueble: si cae arriba, tiene que pasar las
  // fotos, el configurador y las especificaciones para encontrar dónde opinar,
  // y por el camino se pierde la mitad.
  useEffect(() => {
    if (window.location.hash !== '#opiniones') return;
    setAbrirOpiniones(true);
    // Un respiro para que termine de dibujarse lo de arriba; si no, se calcula
    // la posición con media página montada y el salto se queda corto.
    const t = setTimeout(() => {
      // 'instant' a propósito y no el suave de la hoja de estilos: quien llega
      // por este enlace quiere el formulario, no un paseo de dos segundos por
      // toda la ficha. Además el suave no se ejecuta si la pestaña está en
      // segundo plano, que es justo como se abre un enlace desde WhatsApp.
      document.getElementById('opiniones')?.scrollIntoView({ behavior: 'instant', block: 'start' });
    }, 300);
    return () => clearTimeout(t);
  }, [location.hash]);

  const [reviews, setReviews] = useState([]);
  const [form, setForm] = useState({ nombre: '', estrellas: 5, comentario: '', foto: '' });
  const [msg, setMsg] = useState('');
  const [sending, setSending] = useState(false);
  const [subiendoFoto, setSubiendoFoto] = useState(false);

  async function subirFoto(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      setMsg('La foto pesa más de 4 MB. Elige una más liviana.');
      return;
    }
    setSubiendoFoto(true);
    setMsg('');
    try {
      const res = await fetch(`/api/upload-resena?filename=${encodeURIComponent(file.name)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: file,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'No se pudo subir la foto.');
      setForm((f) => ({ ...f, foto: data.url }));
    } catch (err) {
      setMsg(err.message);
    } finally {
      setSubiendoFoto(false);
    }
  }

  useEffect(() => {
    fetch(`/api/reviews?product=${encodeURIComponent(productId)}`)
      .then((r) => r.json())
      .then((d) => setReviews(d.reviews || []))
      .catch(() => {});
  }, [productId]);

  const promedio = reviews.length
    ? (reviews.reduce((sum, r) => sum + r.estrellas, 0) / reviews.length).toFixed(1)
    : null;

  async function enviar(e) {
    e.preventDefault();
    if (!form.nombre.trim() || !form.comentario.trim()) {
      setMsg('Completa tu nombre y comentario.');
      return;
    }
    setSending(true);
    setMsg('');
    try {
      const res = await fetch('/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId, ...form }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'No se pudo enviar tu reseña.');
      // Si mandó foto, la reseña queda pendiente de aprobación: no se agrega a
      // la lista visible todavía.
      if (!form.foto) setReviews([data.review, ...reviews]);
      const teniaFoto = Boolean(form.foto);
      setForm({ nombre: '', estrellas: 5, comentario: '', foto: '' });
      setMsg(
        teniaFoto
          ? '¡Gracias! Tu opinión con foto se publicará cuando la revisemos. ⭐'
          : data.saved ? '¡Gracias por tu opinión! ⭐' : 'Gracias — tu opinión se registró y aparecerá pronto.'
      );
    } catch (err) {
      setMsg(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <section id="opiniones" className="mt-16 scroll-mt-[calc(var(--alto-cabecera,68px)+28px)] border-t border-neutral-200 pt-10">
      <div className="flex flex-wrap items-center gap-4">
        {/* El id de arriba es el destino del enlace que el dueño manda por
            WhatsApp a quien ya recibió su pedido (urlOpinion en sitio.js), y
            el margen de scroll deja hueco para la cabecera pegajosa: sin eso el
            título llega tapado. */}
        <h2 className="text-xl font-semibold tracking-tight">Opiniones</h2>
        {promedio ? (
          <span className="flex items-center gap-2 text-sm text-neutral-600">
            <Stars n={Math.round(promedio)} /> {promedio} de 5 · {reviews.length} opinión{reviews.length !== 1 ? 'es' : ''}
          </span>
        ) : (
          <span className="text-sm text-neutral-500">Sé el primero en opinar</span>
        )}
      </div>

      {/* La lista y el formulario, plegados (dueño, 28/11/2026): las estrellas
          y cuántas hay siguen a la vista arriba. Se abre solo si se llega con
          el enlace #opiniones que el dueño manda para pedir una opinión. */}
      <details open={abrirOpiniones} className="group mt-4">
        <summary className="inline-flex cursor-pointer list-none items-center gap-2 rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium">
          <span className="group-open:hidden">{reviews.length ? 'Ver opiniones y opinar' : 'Dejar mi opinión'}</span>
          <span className="hidden group-open:inline">Ocultar opiniones</span>
          <span className="text-neutral-400 transition group-open:rotate-180">▾</span>
        </summary>
      <div className="mt-6 grid grid-cols-1 gap-10 lg:grid-cols-2">
        <div className="space-y-4">
          {reviews.length === 0 && (
            <p className="rounded-lg border border-dashed border-neutral-300 px-4 py-8 text-center text-sm text-neutral-500">
              Este producto aún no tiene opiniones.
            </p>
          )}
          {reviews.map((r) => (
            <div key={r.id} className="rounded-lg border border-neutral-200 bg-white p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium">{r.nombre}</p>
                <Stars n={r.estrellas} size="text-sm" />
              </div>
              <p className="mt-2 text-sm text-neutral-600">{r.comentario}</p>
              {r.foto && (
                <a href={r.foto} target="_blank" rel="noreferrer" className="mt-2 inline-block">
                  <img loading="lazy" decoding="async" src={r.foto} alt="Foto del cliente" className="h-24 w-24 rounded-lg border border-neutral-200 object-cover" />
                </a>
              )}
              <p className="mt-2 text-xs text-neutral-500">{new Date(r.fecha).toLocaleDateString('es-PE')}</p>
            </div>
          ))}
        </div>

        <form onSubmit={enviar} className="h-fit rounded-xl border border-neutral-200 bg-white p-5">
          <p className="text-sm font-medium">Deja tu opinión</p>
          <div className="mt-3">
            <p className="mb-1 text-xs text-neutral-500">Tu calificación</p>
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5].map((i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setForm({ ...form, estrellas: i })}
                  className={`text-2xl transition ${i <= form.estrellas ? 'text-amber-500' : 'text-neutral-300 hover:text-amber-300'}`}
                  aria-label={`${i} estrellas`}
                >
                  ★
                </button>
              ))}
            </div>
          </div>
          <input
            type="text"
            placeholder="Tu nombre"
            value={form.nombre}
            onChange={(e) => setForm({ ...form, nombre: e.target.value })}
            maxLength={60}
            className="mt-3 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm outline-none focus:border-ink"
          />
          <textarea
            placeholder="Cuéntanos qué te pareció el producto"
            value={form.comentario}
            onChange={(e) => setForm({ ...form, comentario: e.target.value })}
            maxLength={500}
            rows={4}
            className="mt-3 w-full resize-none rounded-lg border border-neutral-300 px-3 py-2 text-sm outline-none focus:border-ink"
          />
          {/* Foto opcional del mueble instalado. Se revisa antes de publicarse. */}
          <div className="mt-3">
            {form.foto ? (
              <div className="flex items-center gap-2">
                <img loading="lazy" decoding="async" src={form.foto} alt="" className="h-14 w-14 rounded-lg border border-neutral-200 object-cover" />
                <button
                  type="button"
                  onClick={() => setForm({ ...form, foto: '' })}
                  className="text-xs text-neutral-500 hover:text-neutral-700"
                >
                  Quitar foto
                </button>
              </div>
            ) : (
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-neutral-500 hover:text-neutral-700">
                <span className="rounded-lg border border-neutral-300 px-3 py-1.5">📷 {subiendoFoto ? 'Subiendo...' : 'Agregar foto (opcional)'}</span>
                <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={subirFoto} disabled={subiendoFoto} />
              </label>
            )}
          </div>
          {msg && <p className="mt-2 text-xs text-neutral-500">{msg}</p>}
          <button
            disabled={sending}
            className="mt-3 w-full rounded-lg bg-ink px-6 py-2.5 text-sm font-medium text-white transition hover:bg-neutral-800 disabled:opacity-60"
          >
            {sending ? 'Enviando...' : 'Publicar opinión'}
          </button>
        </form>
      </div>
      </details>
    </section>
  );
}
