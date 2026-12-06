import { useEffect, useRef, useState } from 'react';

// Mapa para marcar el punto exacto de entrega (solo Lima).
// Usa Leaflet + OpenStreetMap (gratuito, sin llave de API), cargado desde index.html.
// El cliente puede: tocar el mapa, arrastrar el pin, o usar su ubicación actual (GPS).
const LIMA_CENTER = [-12.0464, -77.0428];

export default function MapPicker({ onChange, onGeoDistrict }) {
  const mapEl = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const onChangeRef = useRef(onChange);
  const onGeoDistrictRef = useRef(onGeoDistrict);
  const [coords, setCoords] = useState(null);
  const [geoStatus, setGeoStatus] = useState('');
  // El script de Leaflet (cargado en index.html) puede tardar en llegar, sobre
  // todo en conexiones lentas o celulares. Se espera activamente en vez de
  // revisar window.L una sola vez, para no dejar el mapa roto para siempre.
  const [leafletReady, setLeafletReady] = useState(() => Boolean(window.L));

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    onGeoDistrictRef.current = onGeoDistrict;
  }, [onGeoDistrict]);

  useEffect(() => {
    if (window.L) {
      setLeafletReady(true);
      return;
    }
    const interval = setInterval(() => {
      if (window.L) {
        setLeafletReady(true);
        clearInterval(interval);
      }
    }, 150);
    const timeout = setTimeout(() => clearInterval(interval), 8000); // deja de intentar tras 8s
    return () => {
      clearInterval(interval);
      clearTimeout(timeout);
    };
  }, []);

  useEffect(() => {
    if (!leafletReady || !mapEl.current || mapRef.current) return;
    const L = window.L;
    const map = L.map(mapEl.current).setView(LIMA_CENTER, 11);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);
    map.on('click', (e) => setPoint(e.latlng.lat, e.latlng.lng));
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, [leafletReady]);

  function setPoint(lat, lng) {
    const L = window.L;
    const map = mapRef.current;
    if (!L || !map) return;
    const point = { lat: +lat.toFixed(6), lng: +lng.toFixed(6) };
    if (!markerRef.current) {
      markerRef.current = L.marker([lat, lng], { draggable: true }).addTo(map);
      markerRef.current.on('dragend', () => {
        const p = markerRef.current.getLatLng();
        setPoint(p.lat, p.lng);
      });
    } else {
      markerRef.current.setLatLng([lat, lng]);
    }
    setCoords(point);
    onChangeRef.current?.(point);
  }

  // Convierte el lat/lng del GPS a un nombre de distrito (geocodificación
  // inversa vía Nominatim/OpenStreetMap, gratuito y sin llave). El distrito
  // detectado solo se sugiere — el campo sigue siendo editable por si el
  // GPS se equivoca o el cliente prefiere elegir otro.
  async function detectarDistrito(lat, lng) {
    if (!onGeoDistrictRef.current) return;
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=14&addressdetails=1`
      );
      const data = await res.json();
      const a = data?.address || {};
      const distrito = a.suburb || a.city_district || a.town || a.village || a.neighbourhood;
      if (distrito) onGeoDistrictRef.current(distrito);
    } catch {
      // Sin distrito automático: el cliente lo elige a mano en el buscador.
    }
  }

  function usarUbicacionActual() {
    if (!navigator.geolocation) {
      setGeoStatus('Tu navegador no permite obtener la ubicación.');
      return;
    }
    setGeoStatus('Obteniendo tu ubicación...');
    const alObtener = (pos) => {
      const { latitude, longitude } = pos.coords;
      mapRef.current?.setView([latitude, longitude], 16);
      setPoint(latitude, longitude);
      setGeoStatus('');
      detectarDistrito(latitude, longitude);
    };
    // Cada fallo con su explicación (lo reportó el dueño desde su iPhone,
    // 06/12/2026): antes todo decía «no pudimos» y el cliente no sabía qué
    // hacer. Si el GPS preciso tarda (pasa bajo techo), se reintenta con la
    // ubicación aproximada, que suele bastar para poner el pin.
    const alFallar = (err, reintento) => {
      if (err?.code === 1) {
        setGeoStatus(
          'El permiso de ubicación está bloqueado. En iPhone: Ajustes → Privacidad y seguridad → Localización → Sitios web de Safari → «Al usarse la app». O marca el punto en el mapa.'
        );
        return;
      }
      if (!reintento) {
        navigator.geolocation.getCurrentPosition(alObtener, (e) => alFallar(e, true), {
          enableHighAccuracy: false,
          timeout: 20000,
          maximumAge: 300000,
        });
        return;
      }
      setGeoStatus('No pudimos obtener tu ubicación. Revisa que el GPS esté encendido o marca el punto en el mapa.');
    };
    navigator.geolocation.getCurrentPosition(alObtener, (e) => alFallar(e, false), {
      enableHighAccuracy: true,
      timeout: 10000,
    });
  }

  if (!leafletReady) {
    return (
      <p className="rounded-lg bg-neutral-100 px-4 py-3 text-sm text-neutral-500">
        Cargando mapa...
      </p>
    );
  }

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-neutral-600">
          Marca el punto exacto de entrega <span className="text-neutral-400">(recomendado)</span>
        </p>
        <button
          type="button"
          onClick={usarUbicacionActual}
          className="rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-medium transition hover:border-ink"
        >
          📍 Usar mi ubicación actual
        </button>
      </div>
      <div ref={mapEl} className="h-64 w-full overflow-hidden rounded-lg border border-neutral-200" />
      {coords && (
        <p className="mt-2 text-xs text-neutral-500">
          ✓ Punto marcado: {coords.lat}, {coords.lng} — puedes arrastrar el pin para ajustarlo.
        </p>
      )}
      {geoStatus && <p className="mt-2 text-xs text-neutral-500">{geoStatus}</p>}
    </div>
  );
}
