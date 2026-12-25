"use client";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import type { LaufAdresse, Punkt } from "@/lib/laufliste";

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
    points.clearLayers();
    const placed = rows.filter((r) => r.lat !== null && r.lon !== null);
    for (const r of placed) {
      const on = selected.has(r.id);
      L.circleMarker([r.lat!, r.lon!], {
        radius: (r.einheiten > 2 ? 10 : 8) + (on ? 2 : 0),
        color: on ? "#ffffff" : "#050811",
        weight: on ? 3 : 1.5,
        fillColor: colorOf(r),
        fillOpacity: 0.95,
      })
        .on("click", (e) => {
          L.DomEvent.stopPropagation(e);
          if (handlers.current.drawing) handlers.current.onAddPoint([e.latlng.lat, e.latlng.lng]);
          else handlers.current.onOpen(r.id);
        })
        .addTo(points);
    }
    if (placed.length && fitted.current !== fitKey) {
      map.fitBounds(L.latLngBounds(placed.map((r) => [r.lat!, r.lon!] as [number, number])), { padding: [24, 24], maxZoom: 18 });
      fitted.current = fitKey;
    }
  }, [ctx, rows, colorOf, selected, fitKey]);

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
