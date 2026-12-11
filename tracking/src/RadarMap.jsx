import { useEffect, useRef } from "react";

const HOME = [-9.9754, -67.8249];

export default function RadarMap({ position, demo, focusKey }) {
  const container = useRef(null);
  const map = useRef(null);
  const marker = useRef(null);
  const accuracy = useRef(null);
  const latest = useRef(position);
  const centered = useRef(false);
  latest.current = position;

  useEffect(() => {
    let disposed = false;
    let resizeObserver;
    import("leaflet").then((L) => {
      if (disposed || !container.current) return;
      const instance = L.map(container.current, {
        zoomControl: false,
        attributionControl: true,
        scrollWheelZoom: false,
      }).setView(HOME, 14);
      map.current = instance;
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "© <a href=\"https://www.openstreetmap.org/copyright\" target=\"_blank\" rel=\"noreferrer\">OpenStreetMap</a> contributors",
      }).addTo(instance);
      L.control.zoom({ position: "bottomright" }).addTo(instance);
      resizeObserver = new ResizeObserver(() => instance.invalidateSize());
      resizeObserver.observe(container.current);
      const fix = latest.current;
      if (fix) {
        addOrMoveMarker(L, instance, fix, false);
        centered.current = true;
      }
    });
    return () => {
      disposed = true;
      if (resizeObserver) resizeObserver.disconnect();
      if (map.current) map.current.remove();
      map.current = null;
      marker.current = null;
      accuracy.current = null;
    };
  }, []);

  useEffect(() => {
    let disposed = false;
    import("leaflet").then((L) => {
      const instance = map.current;
      if (disposed || !instance) return;
      if (!position) {
        if (marker.current) marker.current.remove();
        if (accuracy.current) accuracy.current.remove();
        marker.current = null;
        accuracy.current = null;
        centered.current = false;
        return;
      }
      addOrMoveMarker(L, instance, position, demo);
      const point = [position.latitude, position.longitude];
      if (!centered.current || focusKey > 0) {
        instance.flyTo(point, 16, { animate: true, duration: 0.8 });
        centered.current = true;
      } else {
        instance.panTo(point, { animate: true, duration: 0.65 });
      }
    });
    return () => {
      disposed = true;
    };
  }, [position, demo, focusKey]);

  function addOrMoveMarker(L, instance, fix, isDemo) {
    const point = [fix.latitude, fix.longitude];
    if (!marker.current) {
      marker.current = L.circleMarker(point, {
        radius: 9,
        weight: 3,
        color: "#e8fff6",
        fillColor: isDemo ? "#77cfff" : "#62e2b3",
        fillOpacity: 1,
        className: isDemo ? "radar-marker demo-marker" : "radar-marker",
      }).addTo(instance);
      accuracy.current = L.circle(point, {
        radius: Math.min(Math.max(fix.accuracy || 0, 20), 1000),
        color: isDemo ? "#77cfff" : "#62e2b3",
        weight: 1,
        opacity: 0.45,
        fillOpacity: 0.12,
        className: "radar-accuracy",
      }).addTo(instance);
    } else {
      marker.current.setLatLng(point);
      if (accuracy.current) {
        accuracy.current.setLatLng(point);
        accuracy.current.setRadius(Math.min(Math.max(fix.accuracy || 0, 20), 1000));
      }
      marker.current.setStyle({
        fillColor: isDemo ? "#77cfff" : "#62e2b3",
        className: isDemo ? "radar-marker demo-marker" : "radar-marker",
      });
    }
  }

  return <div className="radar-map" ref={container} role="img" aria-label="Mapa de Rio Branco com a localização compartilhada" />;
}
