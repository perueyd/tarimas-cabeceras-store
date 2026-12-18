import { useCatalog } from '../context/CatalogContext.jsx';
import { mediosAceptados } from '../lib/mediosAceptados.js';

// Los logos de los medios de pago, como etiquetas de texto con el color de
// cada marca: sin imágenes que descargar (la tienda ya va justa de datos en
// el celular) y siempre nítidas. Qué sale lo decide mediosAceptados().
const COLOR = {
  Visa: 'text-[#1a1f71]',
  Mastercard: 'text-[#eb001b]',
  'American Express': 'text-[#2e77bc]',
  'Diners Club': 'text-[#004a97]',
  'Apple Pay': 'text-black',
  'Google Pay': 'text-[#5f6368]',
  Yape: 'text-[#742284]',
  Plin: 'text-[#00b2a9]',
  'Cuotéalo BCP': 'text-[#ff7800]',
};

export default function MediosDePago({ className = '' }) {
  const { storeConfig, products } = useCatalog();
  const grupos = mediosAceptados(storeConfig, products);
  if (!grupos.length) return null;
  return (
    <div className={className}>
      {grupos.map((g) => (
        <div key={g.titulo} className="mt-2 first:mt-0">
          <p className="text-[11px] uppercase tracking-wide text-neutral-500">{g.titulo}</p>
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {g.marcas.map((m) => (
              <li key={m} className={`rounded-md border border-neutral-200 bg-white px-2 py-0.5 text-[11px] font-bold ${COLOR[m] || 'text-neutral-700'}`}>
                {m}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
