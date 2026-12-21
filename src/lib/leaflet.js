// Leaflet (el mapa del pago) servido desde la propia tienda.
//
// Antes se descargaba de unpkg.com en index.html, en TODAS las páginas aunque
// el mapa solo sale en el pago. El 21/12/2026 el panel mostró «Bloqueado por la
// política de seguridad» hacia unpkg.com: depender de otro dominio para que el
// cliente marque su dirección es un punto de falla que no hace falta. Ahora va
// dentro del propio sitio y solo se descarga al abrir el mapa (MapPicker).
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import iconoUrl from 'leaflet/dist/images/marker-icon.png';
import icono2xUrl from 'leaflet/dist/images/marker-icon-2x.png';
import sombraUrl from 'leaflet/dist/images/marker-shadow.png';

// Leaflet busca el pin por una ruta relativa a su CSS, que con Vite no existe:
// sin esto el pin sale como una imagen rota. Se le dan las direcciones reales.
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({ iconUrl: iconoUrl, iconRetinaUrl: icono2xUrl, shadowUrl: sombraUrl });

export default L;
