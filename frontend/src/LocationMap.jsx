import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export const COMPANY_COORDS = [12.9768082, 80.1789168];
export const COMPANY_MAPS_URL = "https://maps.app.goo.gl/1gk7i3MspLnNjCtr8?g_st=aw";
export const COMPANY_DIRECTIONS_URL = `https://www.google.com/maps/dir/?api=1&destination=${COMPANY_COORDS[0]},${COMPANY_COORDS[1]}`;

function escapeHtml(text) {
  return String(text ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export default function LocationMap({ companyName = "Sri Sai Laxmi Builders", address = "" }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: COMPANY_COORDS,
      zoom: 17,
      scrollWheelZoom: true,
      zoomControl: true
    });
    mapRef.current = map;

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19
    }).addTo(map);

    const safeName = escapeHtml(companyName || "Sri Sai Laxmi Builders");
    const safeAddress = escapeHtml(address || "46/35, Kamarajar St, NGO Colony, B.V. Nagar, Nanganallur, Chennai 600061");

    const customPin = L.divIcon({
      className: "ssl-map-marker-wrap",
      html: `
        <div class="ssl-map-marker-label">${safeName}</div>
        <div class="ssl-map-marker-pin" aria-hidden="true">
          <svg width="34" height="44" viewBox="0 0 34 44" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M17 1C8.163 1 1 8.163 1 17C1 28.6 17 42.5 17 42.5C17 42.5 33 28.6 33 17C33 8.163 25.837 1 17 1Z" fill="#c9a66b" stroke="#11130f" stroke-width="2"/>
            <circle cx="17" cy="17" r="6.5" fill="#11130f"/>
          </svg>
        </div>
      `,
      iconSize: [210, 82],
      iconAnchor: [105, 80],
      popupAnchor: [0, -72]
    });

    const marker = L.marker(COMPANY_COORDS, {
      icon: customPin,
      title: companyName || "Sri Sai Laxmi Builders"
    }).addTo(map);

    const popupHtml = `
      <div class="ssl-map-popup">
        <strong>${safeName}</strong>
        <p>${safeAddress}</p>
        <div class="ssl-map-popup-actions">
          <a href="${COMPANY_DIRECTIONS_URL}" target="_blank" rel="noopener noreferrer" class="ssl-map-popup-btn">
            Get Directions ↗
          </a>
          <a href="${COMPANY_MAPS_URL}" target="_blank" rel="noopener noreferrer" class="ssl-map-popup-link">
            Open in Google Maps
          </a>
        </div>
      </div>
    `;

    marker.bindPopup(popupHtml, {
      maxWidth: 270,
      className: "ssl-leaflet-popup"
    });

    marker.openPopup();

    setTimeout(() => map.invalidateSize(), 150);

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [companyName, address]);

  return (
    <div
      ref={containerRef}
      className="ssl-interactive-map"
      aria-label="Sri Sai Laxmi Builders location map"
    />
  );
}
