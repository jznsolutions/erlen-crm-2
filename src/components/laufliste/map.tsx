"use client";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import { gruppieren, type LaufAdresse, type Punkt } from "@/lib/laufliste";

/** Bis zu dieser Zoomstufe (Stadtteil von oben) werden Adressen zu Gruppen zusammengefasst. */
const GRUPPEN_ZOOM = 15;
const GRUPPEN_RADIUS = 52;

/** Gruppe als Ring: Anzahl in der Mitte, die Farben zeigen die Anteile. */
function gruppenIcon(farben: string[]): HTMLElement {
  const n = new Map<string, number>();
  for (const f of farben) n.set(f, (n.get(f) ?? 0) + 1);
  const teile = [...n].sort((a, b) => b[1] - a[1]);
  let bis = 0;
  const ring = teile.map(([f, c]) => {
    const von = bis;
    bis += (c / farben.length) * 100;
    return `${f} ${von}% ${bis}%`;
  });
  const div = document.createElement("div");
  div.className = "lauf-gruppe";
  div.style.width = div.style.height = "100%";
  div.style.background = `conic-gradient(${ring.join(", ")})`;
  div.style.setProperty("--glow", `${teile[0][0]}99`);
  const span = document.createElement("span");
  span.textContent = String(farben.length);
  div.append(span);
  return div;
}

type Props = {
  rows: LaufAdresse[];
  colorOf: (a: LaufAdresse) => string;
  selected: ReadonlySet<string>;
  drawing: boolean;
  polygon: Punkt[];
  onAddPoint: (p: Punkt) => void;
  onOpen: (id: string) => void;
  /** ändert sich → Karte auf die Adressen einpassen */
  fitKey: string;
};

export function LauflisteMap({ rows, colorOf, selected, drawing, polygon, onAddPoint, onOpen, fitKey }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const [ctx, setCtx] = useState<{ L: typeof Leaflet; map: Leaflet.Map; points: Leaflet.LayerGroup; area: Leaflet.LayerGroup } | null>(null);
  const [zoom, setZoom] = useState(13);
  const fitted = useRef("");
  const handlers = useRef({ drawing, onAddPoint, onOpen });
  useEffect(() => {
    handlers.current = { drawing, onAddPoint, onOpen };
  });

  // Karte einmal anlegen (Leaflet läuft nur im Browser)
  useEffect(() => {
    let map: Leaflet.Map | null = null;
    let stop = false;
    void import("leaflet").then((mod) => {
      const L = (mod as unknown as { default?: typeof Leaflet }).default ?? mod;
      if (stop || !el.current) return;
      map = L.map(el.current, { preferCanvas: true, doubleClickZoom: false }).setView([50.87, 8.02], 13);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(map);
      map.attributionControl.setPrefix(false);
      map.on("click", (e: Leaflet.LeafletMouseEvent) => {
        if (handlers.current.drawing) handlers.current.onAddPoint([e.latlng.lat, e.latlng.lng]);
      });
      map.on("zoomend", () => setZoom(map!.getZoom()));
      let me: Leaflet.CircleMarker | null = null;
      map.on("locationfound", (e: Leaflet.LocationEvent) => {
        if (me) me.setLatLng(e.latlng);
        else me = L.circleMarker(e.latlng, { radius: 7, color: "#4f8bff", weight: 3, fillColor: "#fff", fillOpacity: 1, interactive: false }).addTo(map!);
      });
      map.locate({ watch: true, enableHighAccuracy: true });
      setCtx({ L, map, points: L.layerGroup().addTo(map), area: L.layerGroup().addTo(map) });
    });
    return () => {
      stop = true;
      map?.stopLocate();
      map?.remove();
    };
  }, []);

  // Adressen zeichnen
  useEffect(() => {
    if (!ctx) return;
    const { L, map, points } = ctx;
    const placed = rows.filter((r) => r.lat !== null && r.lon !== null);
    if (placed.length && fitted.current !== fitKey) {
      fitted.current = fitKey;
      map.fitBounds(L.latLngBounds(placed.map((r) => [r.lat!, r.lon!] as [number, number])), { padding: [24, 24], maxZoom: 18, animate: false });
    }
    points.clearLayers();
    // Beim Einzeichnen bleiben die Adressen einzeln sichtbar, damit die Grenze genau sitzt.
    const z = map.getZoom();
    const gruppen = !drawing && z <= GRUPPEN_ZOOM ? gruppieren(placed.map((r) => map.project([r.lat!, r.lon!], z)), GRUPPEN_RADIUS) : placed.map((_, i) => [i]);
    for (const g of gruppen) {
      if (g.length > 1) {
        const drin = g.map((i) => placed[i]);
        const bounds = L.latLngBounds(drin.map((r) => [r.lat!, r.lon!] as [number, number]));
        const mitte = L.latLng(drin.reduce((s, r) => s + r.lat!, 0) / g.length, drin.reduce((s, r) => s + r.lon!, 0) / g.length);
        const size = g.length < 10 ? 36 : g.length < 50 ? 42 : 48;
        L.marker(mitte, { icon: L.divIcon({ html: gruppenIcon(drin.map(colorOf)), className: "", iconSize: [size, size] }), alt: `${g.length} Adressen` })
          .on("click", () => map.setView(bounds.getCenter(), Math.min(18, Math.max(z + 1, map.getBoundsZoom(bounds, false, L.point(24, 24))))))
          .addTo(points);
        continue;
      }
      const r = placed[g[0]];
      const on = selected.has(r.id);
      const radius = (z < 15 ? 5 : r.einheiten > 2 ? 10 : 8) + (on ? 2 : 0);
      if (!drawing) L.circleMarker([r.lat!, r.lon!], { radius: radius + 5, stroke: false, fillColor: colorOf(r), fillOpacity: 0.3, interactive: false }).addTo(points);
      L.circleMarker([r.lat!, r.lon!], {
        radius,
        color: on || !drawing ? "#ffffff" : "#050811",
        weight: on ? 3 : 1.5,
        fillColor: colorOf(r),
        fillOpacity: 1,
      })
        .on("click", (e) => {
          L.DomEvent.stopPropagation(e);
          if (handlers.current.drawing) handlers.current.onAddPoint([e.latlng.lat, e.latlng.lng]);
          else handlers.current.onOpen(r.id);
        })
        .addTo(points);
    }
  }, [ctx, rows, colorOf, selected, drawing, zoom, fitKey]);

  // Gebiet zeichnen
  useEffect(() => {
    if (!ctx) return;
    const { L, area } = ctx;
    area.clearLayers();
    if (polygon.length > 1) L.polygon(polygon, { color: "#a78bfa", weight: 3, fillColor: "#7c5cff", fillOpacity: 0.18, interactive: false }).addTo(area);
    for (const p of polygon) L.circleMarker(p, { radius: 5, color: "#a78bfa", weight: 2, fillColor: "#fff", fillOpacity: 1, interactive: false }).addTo(area);
  }, [ctx, polygon]);

  // Leaflet setzt eigene Klassen auf das Element – die className darf sich deshalb nie ändern.
  return (
    <div data-drawing={drawing}>
      <div ref={el} data-testid="laufliste-karte" className="lauf-map relative z-0 h-[62dvh] min-h-80 w-full overflow-hidden rounded-2xl" />
    </div>
  );
}
