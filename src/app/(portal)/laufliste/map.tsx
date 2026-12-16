"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Script from "next/script";
import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

const CDN = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min";
const S: Record<string, [string, string]> = {
  offen: ["Offen", "#2563eb"], kein_interesse: ["Kein Interesse", "#dc2626"], erneut: ["Erneut angehen", "#eab308"],
  nicht_angetroffen: ["Nicht angetroffen", "#8b8b8b"], vertrag: ["Vertrag", "#16a34a"], kein_potenzial: ["Kein Potenzial", "#8b5a2b"],
};
const esc = (s: unknown) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

function parseCsv(text: string) {
  const [head, ...rows] = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean).map((line) =>
    line.split(";").map((v) => v.replace(/^"(.*)"$/, "$1").replace(/""/g, '"')));
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
}

export function LauflisteMap({ admin }: { admin: boolean }) {
  const [db] = useState(() => createClient() as any);
  const [ready, setReady] = useState(false);
  const [rows, setRows] = useState<any[]>([]);
  const [gebiet, setGebiet] = useState("");
  const [filter, setFilter] = useState("");
  const [msg, setMsg] = useState("Lädt …");
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<any>(null);
  const layer = useRef<any>(null);
  const fitted = useRef("");

  const load = useCallback(async () => {
    const all: any[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db.from("laufliste_adressen").select("*").order("id").range(from, from + 999);
      if (error) return setMsg("Fehler: " + error.message);
      all.push(...data);
      if (data.length < 1000) break;
    }
    setRows(all);
    setMsg("");
  }, [db]);

  // Status der anderen alle 30 Sekunden nachladen
  useEffect(() => {
    const first = setTimeout(load, 0);
    const t = setInterval(load, 30000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [load]);

  const gebiete = [...new Set(rows.map((r) => r.gebiet))].sort();
  const current = gebiet || gebiete[0] || "";
  const shown = rows.filter((r) => r.gebiet === current && (!filter || r.status === filter));

  useEffect(() => {
    const L = (window as any).L;
    if (!ready || !L || !el.current) return;
    if (!map.current) {
      map.current = L.map(el.current, { preferCanvas: true }).setView([50.87, 8.02], 13);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(map.current);
      layer.current = L.layerGroup().addTo(map.current);
      map.current.on("locationfound", (e: any) => L.circleMarker(e.latlng, { radius: 6, color: "#000", fillColor: "#fff", fillOpacity: 1 }).addTo(map.current));
      map.current.locate();
    }
    // Offenes Popup nicht durch das Nachladen schließen
    if (map.current._popup?.isOpen()) return;
    layer.current.clearLayers();
    for (const r of shown) {
      const m = L.circleMarker([r.lat, r.lon], { radius: 9, color: "#fff", weight: 2, fillOpacity: 1, fillColor: S[r.status][1] });
      m.bindPopup(() => {
        const box = document.createElement("div");
        box.innerHTML = `<b>${esc(r.name)}</b><div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;margin:8px 0"></div><div style="max-height:160px;overflow:auto;font-size:12px">${Object.entries(r.daten).map(([k, v]) => `<div><b>${esc(k)}:</b> ${esc(v)}</div>`).join("")}</div>`;
        for (const [key, [label, color]] of Object.entries(S)) {
          const b = document.createElement("button");
          b.textContent = label;
          b.style.cssText = `padding:8px 4px;border-radius:6px;border:2px solid ${color};` + (r.status === key ? `background:${color};color:#fff` : "background:#fff;color:#000");
          b.onclick = async () => {
            const { error } = await db.rpc("laufliste_status", { p_id: r.id, p_status: key });
            if (error) return alert("Nicht gespeichert: " + error.message);
            map.current.closePopup();
            setRows((old) => old.map((x) => (x.id === r.id ? { ...x, status: key } : x)));
          };
          box.children[1].appendChild(b);
        }
        return box;
      }, { maxWidth: 280, minWidth: 240 }).addTo(layer.current);
    }
    if (shown.length && fitted.current !== current) {
      map.current.fitBounds(shown.map((r) => [r.lat, r.lon]));
      fitted.current = current;
    }
  });

  useEffect(() => () => { map.current?.remove(); map.current = null; }, []);

  async function upload(file: File) {
    const name = prompt("Name des Gebiets (z. B. Siegen)")?.trim();
    if (!name) return;
    const list = parseCsv(await file.text()).map((r) => {
      const { lat, lon, name: adresse, "HA-ID": ha, ...rest } = r;
      return { gebiet: name, ha_id: ha, name: adresse, lat: Number(lat), lon: Number(lon),
        daten: Object.fromEntries(Object.entries({ "HA-ID": ha, ...rest }).filter(([, v]) => v)) };
    });
    if (!list.length || list.some((r) => !r.ha_id || !r.name || !r.lat || !r.lon)) return alert("CSV passt nicht. Benötigt: name, HA-ID, lat, lon (mit ; getrennt).");
    const { error } = await db.from("laufliste_adressen").upsert(list, { onConflict: "gebiet,ha_id" });
    if (error) return alert("Import fehlgeschlagen: " + error.message);
    setGebiet(name);
    await load();
  }

  const field = "rounded-md border bg-white px-2 py-1.5 text-sm text-black";
  return (
    <div className="space-y-2">
      <link rel="stylesheet" href={CDN + ".css"} />
      <Script src={CDN + ".js"} onReady={() => setReady(true)} />
      <div className="flex flex-wrap items-center gap-2">
        <select className={field} value={current} onChange={(e) => setGebiet(e.target.value)}>
          {gebiete.map((g) => <option key={g}>{g}</option>)}
        </select>
        <select className={field} value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">Alle Status</option>
          {Object.entries(S).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
        </select>
        {admin && (
          <label className={field}>CSV importieren
            <input type="file" accept=".csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
          </label>
        )}
        <span className="text-sm">{msg || `${shown.length} Adressen`}</span>
      </div>
      <div ref={el} className="relative z-0 h-[70dvh] w-full rounded-lg" />
    </div>
  );
}
