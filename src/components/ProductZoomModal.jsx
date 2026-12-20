import { useEffect } from 'react';
import { useDeslizarFotos } from '../lib/deslizarFotos.js';
import ProductImage from './ProductImage.jsx';
import ColorPicker from './ColorPicker.jsx';

// Ventana ampliada del producto: la imagen grande del modelo, un cuadro grande
// con el color/tela elegido, y el selector de color — todo junto para que el
// cliente aprecie bien el tono antes de comprar.
export default function ProductZoomModal({
  open,
  onClose,
  img,
  selectedColor,
  selectedColor2,
  availableColors,
  // Lista aparte para la segunda tela (el detalle). Si no llega, se usan los
  // mismos colores de la tela principal.
  availableColors2,
  zonasManual,
  invertirTelas,
  colorId,
  colorId2,
  onSelectColor,
  onSelectColor2,
  dosTelas,
  setDosTelas,
  aviso,
  productName,
  mostrarColor = true,
  // Pasar a la foto anterior/siguiente sin cerrar (deslizando, con las
  // flechas o con las teclas ← →). Sin él, la ventana muestra una sola foto.
  onPasar,
  posicion = '',
}) {
  const deslizar = useDeslizarFotos((paso) => onPasar?.(paso));
  // Cerrar con la tecla Escape y bloquear el scroll del fondo mientras está abierto.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      if (onPasar && e.key === 'ArrowLeft') onPasar(-1);
      if (onPasar && e.key === 'ArrowRight') onPasar(1);
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose, onPasar]);

  if (!open) return null;

  // Fotos que NO se repintan: fichas de medidas, planos, fotos reales. Ahí no
  // hay ningún color que elegir, así que la mitad de la ventana se usaba para
  // ofrecer 21 círculos que no aplican, y la ficha quedaba encajada en la otra
  // mitad, ilegible. En ese caso la foto se lleva la ventana entera.
  const soloFoto = img.tintable === false;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Vista ampliada de ${productName}`}
    >
      <div
        className={`relative max-h-[92vh] w-full overflow-auto rounded-2xl bg-white p-4 sm:p-6 ${
          soloFoto ? 'max-w-6xl' : 'max-w-4xl'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar"
          className="absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-neutral-100 text-neutral-600 hover:bg-neutral-200"
        >
          ✕
        </button>

        {onPasar && (
          <>
            <button
              type="button"
              onClick={() => onPasar(-1)}
              aria-label="Foto anterior"
              className="fixed left-2 top-1/2 z-[60] flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-2xl text-neutral-700 shadow hover:bg-white sm:left-4"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={() => onPasar(1)}
              aria-label="Foto siguiente"
              className="fixed right-2 top-1/2 z-[60] flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-2xl text-neutral-700 shadow hover:bg-white sm:right-4"
            >
              ›
            </button>
          </>
        )}
        {posicion && <p className="absolute left-4 top-4 z-10 rounded-full bg-neutral-100 px-2.5 py-1 text-xs text-neutral-600">{posicion}</p>}

        {soloFoto ? (
          <div {...(onPasar ? deslizar : {})}>
            <p className={`mb-3 pr-10 text-lg font-semibold tracking-tight ${posicion ? 'pl-14' : ''}`}>{productName}</p>
            <img
              src={img.src}
              alt={productName}
              className="max-h-[78vh] w-full rounded-xl object-contain"
            />
          </div>
        ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* Imagen grande del modelo. En el celular se queda pegada arriba
              mientras se baja a los colores: antes se iba fuera de la
              pantalla y el cliente no veía el cambio (dueño, 27/11/2026). */}
          <div className="sticky -top-4 z-[5] -mx-4 bg-white px-4 pb-2 pt-1 md:static md:mx-0 md:p-0" {...(onPasar ? deslizar : {})}>
          <ProductImage
            baseImage={img.src}
            colorHex={selectedColor?.hex}
            colorHex2={selectedColor2?.hex}
            onDosTelas={setDosTelas}
            alt={productName}
            className="mx-auto aspect-square max-h-[40vh] w-full rounded-xl md:max-h-none"
            tintable={img.tintable}
            mostrarColor={mostrarColor}
            zonasManual={zonasManual}
            invertirTelas={invertirTelas}
          />
          </div>

          {/* Cuadro grande del color/tela + selector */}
          <div>
            <p className="text-lg font-semibold tracking-tight">{productName}</p>

            {/* En el celular sobra: la foto de arriba ya enseña el color y el
                nombre sale junto a «Color:». */}
            <div className="mt-4 hidden items-center gap-4 md:flex">
              <Cuadro color={selectedColor} label={dosTelas ? 'Color principal' : 'Color elegido'} />
              {dosTelas && <Cuadro color={selectedColor2} label="Color del detalle" />}
            </div>

            {/* Sin colores no se dibuja NADA de esto. En un colchón (que se
                vende tal cual) salía el título "Color" y el aviso del tono,
                con la fila de círculos vacía debajo. */}
            {availableColors?.length > 0 && (
              <div className="mt-6">
                <ColorPicker
                  colors={availableColors}
                  selectedId={colorId}
                  onSelect={onSelectColor}
                  titulo={dosTelas ? 'Color principal' : 'Color'}
                  aviso={dosTelas ? undefined : aviso}
                />
              </div>
            )}

            {dosTelas && (
              <div className="mt-5">
                <ColorPicker
                  colors={availableColors2?.length ? availableColors2 : availableColors}
                  selectedId={colorId2}
                  onSelect={onSelectColor2}
                  titulo="Color del detalle"
                  aviso={aviso}
                />
              </div>
            )}
          </div>
        </div>
        )}
      </div>
    </div>
  );
}

// Cuadro grande que muestra el color elegido: la foto real de la tela si la hay,
// o el color plano; con su nombre debajo.
function Cuadro({ color, label }) {
  if (!color) return null;
  return (
    <div className="text-center">
      <div
        className="h-20 w-20 rounded-xl border border-black/10 bg-cover bg-center"
        style={color.img ? { backgroundImage: `url(${color.img})` } : { backgroundColor: color.hex }}
      />
      <p className="mt-1 text-xs text-neutral-500">{label}</p>
      <p className="text-sm font-medium">{color.label}</p>
    </div>
  );
}
