"use client";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import { LocateFixed, Minus, Plus } from "lucide-react";
import type * as MapLibre from "maplibre-gl";
import { toast } from "sonner";
import { Alert } from "@/components/ui/misc";
import { gruppieren, weltPixel, type LaufAdresse, type Punkt } from "@/lib/laufliste";

/** Bis zu dieser Zoomstufe (Stadtteil von oben) werden Adressen zu Gruppen zusammengefasst. */
const GRUPPEN_ZOOM = 15;
const GRUPPEN_RADIUS = 52;
const MAX_ZOOM = 18;

type Props = {
  rows: LaufAdresse[];
  /** eine Farbe je Wohneinheit; gemischte Häuser erscheinen als geteilter Punkt */
  farbenOf: (a: LaufAdresse) => string[];
  selected: ReadonlySet<string>;
  drawing: boolean;
  polygon: Punkt[];
  onAddPoint: (p: Punkt) => void;
  onOpen: (id: string) => void;
  /** ändert sich → Karte auf die Adressen einpassen */
  fitKey: string;
};

const leer: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
const punkt = (p: Punkt, properties: GeoJSON.GeoJsonProperties = {}): GeoJSON.Feature => ({ type: "Feature", properties, geometry: { type: "Point", coordinates: [p[1], p[0]] } });
const groesse = (plus: number): MapLibre.ExpressionSpecification => ["interpolate", ["linear"], ["zoom"], 12, ["+", ["*", ["get", "r"], 0.55], plus / 2], 14.5, ["+", ["get", "r"], plus], 18, ["+", ["*", ["get", "r"], 1.3], plus]];

/** Helle Karte, leicht entsättigt, damit die Punkte hervorstechen. */
const STIL: MapLibre.StyleSpecification = {
  version: 8,
  sources: {
    osm: { type: "raster", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256, maxzoom: 19, attribution: "© OpenStreetMap" },
    gebiet: { type: "geojson", data: leer },
    ecken: { type: "geojson", data: leer },
    adressen: { type: "geojson", data: leer },
  },
  layers: [
    { id: "grund", type: "background", paint: { "background-color": "#eef1f5" } },
    { id: "osm", type: "raster", source: "osm", paint: { "raster-saturation": -0.3, "raster-brightness-min": 0.08 } },
    { id: "schein", type: "circle", source: "adressen", filter: ["get", "schein"], paint: { "circle-color": ["get", "farbe"], "circle-opacity": 0.3, "circle-radius": groesse(5) } },
    { id: "adressen", type: "circle", source: "adressen", paint: { "circle-color": ["get", "farbe"], "circle-radius": groesse(0), "circle-stroke-color": ["get", "rand"], "circle-stroke-width": ["get", "dicke"] } },
    { id: "gebiet", type: "fill", source: "gebiet", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": "#7c5cff", "fill-opacity": 0.2 } },
    { id: "grenze", type: "line", source: "gebiet", paint: { "line-color": "#6d3df5", "line-width": 3 } },
    { id: "ecken", type: "circle", source: "ecken", paint: { "circle-color": "#fff", "circle-radius": 5, "circle-stroke-color": "#6d3df5", "circle-stroke-width": 2 } },
  ],
};

function anteile(farben: string[]) {
  const n = new Map<string, number>();
  for (const f of farben) n.set(f, (n.get(f) ?? 0) + 1);
  const teile = [...n].sort((a, b) => b[1] - a[1]);
  let bis = 0;
  const ring = teile.map(([f, c]) => {
    const von = bis;
    bis += (c / farben.length) * 100;
    return `${f} ${von}% ${bis}%`;
  });
  return { kreis: `conic-gradient(${ring.join(", ")})`, haupt: teile[0][0] };
}

/** Haus mit verschiedenen Status: Punkt mit einem Tortenstück je Wohneinheit. */
function gemischtElement(farben: string[], name: string): HTMLButtonElement {
  const el = document.createElement("button");
  el.type = "button";
  el.className = "lauf-gemischt";
  el.ariaLabel = `${name} öffnen`;
  el.style.background = anteile(farben).kreis;
  return el;
}

/** Gruppe als Ring: Anzahl in der Mitte, die Farben zeigen die Anteile. */
function gruppenElement(farben: string[], anzahl: number): HTMLButtonElement {
  const { kreis, haupt } = anteile(farben);
  const el = document.createElement("button");
  el.type = "button";
  el.className = "lauf-gruppe";
  el.ariaLabel = `${anzahl} Adressen anzeigen`;
  el.style.width = el.style.height = `${anzahl < 10 ? 36 : anzahl < 50 ? 42 : 48}px`;
  el.style.background = kreis;
  el.style.setProperty("--glow", `${haupt}99`);
  const span = document.createElement("span");
  span.textContent = String(anzahl);
  el.append(span);
  return el;
}

const KNOPF = "grid size-10 place-items-center text-slate-800 transition hover:bg-slate-100 active:bg-slate-200";
const KASTEN = "overflow-hidden rounded-xl border border-slate-900/10 bg-white shadow-lg";

export function LauflisteMap({ rows, farbenOf, selected, drawing, polygon, onAddPoint, onOpen, fitKey }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const nadel = useRef<SVGSVGElement>(null);
  const standort = useRef<[number, number] | null>(null);
  const [ctx, setCtx] = useState<{ gl: typeof MapLibre; map: MapLibre.Map } | null>(null);
  const [fehler, setFehler] = useState(false);
  const [stufe, setStufe] = useState(13);
  const fitted = useRef("");
  const handlers = useRef({ drawing, onAddPoint, onOpen });
  useEffect(() => {
    handlers.current = { drawing, onAddPoint, onOpen };
  });

  // Karte einmal anlegen (läuft nur im Browser)
  useEffect(() => {
    let map: MapLibre.Map | null = null;
    let watch: number | null = null;
    let stop = false;
    import("maplibre-gl")
      .then((gl) => {
        if (stop || !el.current) return;
        gl.setWorkerUrl("/maplibre/worker.mjs");
        const m = new gl.Map({
          container: el.current, style: STIL, center: [8.02, 50.87], zoom: 12, maxZoom: MAX_ZOOM, maxPitch: 0,
          pitchWithRotate: false, touchPitch: false, doubleClickZoom: false, attributionControl: { compact: false },
          locale: { "Map.Title": "Karte" },
        });
        map = m;
        // Zoomstufe wie bei OpenStreetMap (MapLibre zählt eine Stufe niedriger)
        const merken = () => setStufe(Math.floor(m.getZoom() + 1.01));
        m.on("zoomend", merken);
        m.on("rotate", () => {
          if (nadel.current) nadel.current.style.transform = `rotate(${-m.getBearing()}deg)`;
        });
        m.on("click", (e) => {
          const h = handlers.current;
          if (h.drawing) return h.onAddPoint([e.lngLat.lat, e.lngLat.lng]);
          const { x, y } = e.point;
          const nah = m
            .queryRenderedFeatures([[x - 10, y - 10], [x + 10, y + 10]], { layers: ["adressen"] })
            .map((f) => ({ id: String(f.properties.id), p: m.project((f.geometry as GeoJSON.Point).coordinates as [number, number]) }))
            .sort((a, b) => Math.hypot(a.p.x - x, a.p.y - y) - Math.hypot(b.p.x - x, b.p.y - y))[0];
          if (nah) h.onOpen(nah.id);
        });
        m.once("style.load", () => {
          if (stop) return;
          merken();
          setCtx({ gl, map: m });
        });
        const ich = document.createElement("div");
        ich.className = "lauf-ich";
        const marke = new gl.Marker({ element: ich });
        watch = navigator.geolocation?.watchPosition(
          (p) => {
            const neu = !standort.current;
            standort.current = [p.coords.longitude, p.coords.latitude];
            marke.setLngLat(standort.current);
            if (neu) marke.addTo(m);
          },
          () => undefined,
          { enableHighAccuracy: true, maximumAge: 5000 },
        ) ?? null;
      })
      .catch(() => !stop && setFehler(true));
    return () => {
      stop = true;
      if (watch !== null) navigator.geolocation.clearWatch(watch);
      standort.current = null;
      map?.remove();
    };
  }, []);

  // Auf die Adressen einpassen (nur wenn Gebiet oder Person wechselt)
  useEffect(() => {
    if (!ctx || fitted.current === fitKey) return;
    const p = rows.filter((r) => r.lat !== null && r.lon !== null);
    if (!p.length) return;
    fitted.current = fitKey;
    ctx.map.fitBounds(p.reduce((b, r) => b.extend([r.lon!, r.lat!]), new ctx.gl.LngLatBounds()), { padding: { top: 36, bottom: 36, left: 36, right: 76 }, maxZoom: 17, duration: 0 });
  }, [ctx, rows, fitKey]);

  // Adressen zeichnen
  useEffect(() => {
    if (!ctx) return;
    const { gl, map } = ctx;
    const placed = rows.filter((r) => r.lat !== null && r.lon !== null);
    // Beim Einzeichnen bleiben die Adressen einzeln sichtbar, damit die Grenze genau sitzt.
    const gruppen = !drawing && stufe <= GRUPPEN_ZOOM ? gruppieren(placed.map((r) => weltPixel([r.lat!, r.lon!], stufe)), GRUPPEN_RADIUS) : placed.map((_, i) => [i]);
    const marker: MapLibre.Marker[] = [];
    const einzeln: GeoJSON.Feature[] = [];
    for (const g of gruppen) {
      if (g.length > 1) {
        const drin = g.map((i) => placed[i]);
        const bounds = drin.reduce((b, r) => b.extend([r.lon!, r.lat!]), new gl.LngLatBounds());
        const knopf = gruppenElement(drin.flatMap(farbenOf), g.length);
        knopf.addEventListener("click", (e) => {
          e.stopPropagation();
          const bearing = map.getBearing();
          const passt = map.cameraForBounds(bounds, { padding: 40, bearing })?.zoom ?? 0;
          map.easeTo({ center: bounds.getCenter(), zoom: Math.min(17, Math.max(map.getZoom() + 1, passt)), bearing, duration: 500 });
        });
        marker.push(new gl.Marker({ element: knopf }).setLngLat([drin.reduce((s, r) => s + r.lon!, 0) / g.length, drin.reduce((s, r) => s + r.lat!, 0) / g.length]).addTo(map));
        continue;
      }
      const r = placed[g[0]];
      const on = selected.has(r.id);
      const farben = farbenOf(r);
      if (!drawing && new Set(farben).size > 1) {
        const knopf = gemischtElement(farben, r.strasse ?? r.name);
        knopf.addEventListener("click", (e) => {
          e.stopPropagation();
          handlers.current.onOpen(r.id);
        });
        marker.push(new gl.Marker({ element: knopf }).setLngLat([r.lon!, r.lat!]).addTo(map));
        continue;
      }
      einzeln.push(punkt([r.lat!, r.lon!], { id: r.id, farbe: farben[0], r: (r.einheiten > 2 ? 9 : 7) + (on ? 2 : 0), rand: on ? "#1e1b4b" : "#ffffff", dicke: on ? 3 : 1.5, schein: !drawing }));
    }
    map.getSource<MapLibre.GeoJSONSource>("adressen")?.setData({ type: "FeatureCollection", features: einzeln });
    return () => marker.forEach((m) => m.remove());
  }, [ctx, rows, farbenOf, selected, drawing, stufe]);

  // Gebiet zeichnen
  useEffect(() => {
    if (!ctx) return;
    const { map } = ctx;
    const ring = [...polygon, ...polygon.slice(0, 1)].map(([lat, lon]) => [lon, lat]);
    const flaeche: GeoJSON.Feature[] = polygon.length > 2
      ? [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ring] } }]
      : polygon.length === 2 ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: ring.slice(0, 2) } }] : [];
    map.getSource<MapLibre.GeoJSONSource>("gebiet")?.setData({ type: "FeatureCollection", features: flaeche });
    map.getSource<MapLibre.GeoJSONSource>("ecken")?.setData({ type: "FeatureCollection", features: polygon.map((p) => punkt(p)) });
  }, [ctx, polygon]);

  useEffect(() => {
    if (ctx) ctx.map.getCanvas().style.cursor = drawing ? "crosshair" : "";
  }, [ctx, drawing]);

  const zumStandort = () => {
    if (!ctx) return;
    const hin = (center: [number, number]) => ctx.map.easeTo({ center, zoom: Math.max(ctx.map.getZoom(), 16), duration: 700 });
    if (standort.current) return hin(standort.current);
    if (!navigator.geolocation) return void toast.error("Dein Gerät gibt keinen Standort frei.");
    navigator.geolocation.getCurrentPosition(
      (p) => hin([p.coords.longitude, p.coords.latitude]),
      (e) => toast.error(e.code === e.PERMISSION_DENIED ? "Bitte erlaube den Standort für diese Seite in den Browser-Einstellungen." : "Dein Standort konnte gerade nicht ermittelt werden."),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  if (fehler) return <Alert tone="warning">Die Karte kann auf diesem Gerät nicht angezeigt werden. Nutze bitte die Ansicht „Liste“.</Alert>;
  // MapLibre setzt eigene Klassen auf das Element – die className darf sich deshalb nie ändern.
  return (
    <div className="relative isolate overflow-hidden rounded-2xl">
      <div ref={el} data-testid="laufliste-karte" className="lauf-map h-[62dvh] min-h-80 w-full" />
      <div className="absolute right-3 top-3 z-10 flex flex-col gap-2">
        <div className={KASTEN}>
          <button type="button" className={`${KNOPF} border-b border-slate-200`} aria-label="Vergrößern" onClick={() => ctx?.map.zoomIn()}><Plus className="size-5" /></button>
          <button type="button" className={KNOPF} aria-label="Verkleinern" onClick={() => ctx?.map.zoomOut()}><Minus className="size-5" /></button>
        </div>
        <button type="button" className={`${KASTEN} ${KNOPF}`} aria-label="Karte nach Norden ausrichten" title="Nach Norden ausrichten" onClick={() => ctx?.map.easeTo({ bearing: 0, duration: 400 })}>
          <svg ref={nadel} viewBox="0 0 24 24" className="size-6" aria-hidden><path d="M12 2.5 16 12H8z" fill="#ff3355" /><path d="M12 21.5 8 12h8z" fill="#94a3b8" /></svg>
        </button>
        <button type="button" className={`${KASTEN} ${KNOPF}`} aria-label="Auf meinen Standort zentrieren" title="Mein Standort" onClick={zumStandort}><LocateFixed className="size-5 text-blue-600" /></button>
      </div>
    </div>
  );
}
