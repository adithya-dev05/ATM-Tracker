import { useEffect, useRef } from "react";
import L from "leaflet";

export default function MapView({ selectedLocation, atms, onMapReady, focusAtmId }) {
  const mapElement = useRef(null);
  const mapRef = useRef(null);
  const locationMarkerRef = useRef(null);
  const atmMarkersRef = useRef([]);

  useEffect(() => {
    if (!mapElement.current || mapRef.current) return;

    const map = L.map(mapElement.current).setView([12.692, 79.976], 12);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    mapRef.current = map;
    onMapReady?.(map);

    const resizeTimer = window.setTimeout(() => map.invalidateSize(), 150);
    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
    };
  }, [onMapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedLocation) return;

    map.setView([selectedLocation.lat, selectedLocation.lon], 14);
    if (locationMarkerRef.current) locationMarkerRef.current.remove();

    locationMarkerRef.current = L.marker([
      selectedLocation.lat,
      selectedLocation.lon,
    ])
      .addTo(map)
      .bindPopup(`📍 ${escapeHtml(selectedLocation.name)}`)
      .openPopup();
  }, [selectedLocation]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    atmMarkersRef.current.forEach((marker) => marker.remove());
    atmMarkersRef.current = atms.map((atm) =>
      L.marker([atm.lat, atm.lon])
        .addTo(map)
        .bindPopup(
          `<b>🏧 ${escapeHtml(atm.name)}</b><br>Bank: ${escapeHtml(atm.bank)}<br>Distance: ${atm.distance.toFixed(2)} km`
        )
    );
  }, [atms]);

  useEffect(() => {
    if (!focusAtmId || !mapRef.current) return;
    const index = atms.findIndex((atm) => atm.id === focusAtmId);
    if (index < 0) return;
    mapRef.current.setView([atms[index].lat, atms[index].lon], 18);
    atmMarkersRef.current[index]?.openPopup();
  }, [focusAtmId, atms]);

  return <div id="map" ref={mapElement} aria-label="Map showing nearby ATMs" />;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}
