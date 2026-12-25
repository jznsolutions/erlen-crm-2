// Technische Qualitätskontrolle:  npm run qa
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";

const json = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url), "utf8"));
const sh = (c, a) => { const r = spawnSync(c, a, { encoding: "utf8", maxBuffer: 1 << 28 }); return r.stdout + r.stderr; };
let bad = 0;
const check = (ok, text) => { if (!ok) bad++; console.log(`  ${ok ? "OK    " : "FEHLER"} ${text}`); };

console.log("Sprecherspur");
const vo = json("../src/data/voiceover.json");
const dur = json("../src/data/voice-durations.json");
const LEN = { main: 75, recruiting: 20, brand: 30, performance: 15 };
const SCENES = { main: [8, 19, 34, 49, 64, 75], recruiting: [15, 20], brand: [24, 30], performance: [11, 15] };
for (const [track, lines] of Object.entries(vo)) {
  lines.forEach((l, i) => {
    const d = dur[l.id];
    if (d === undefined) return check(false, `${track}/${l.id}: keine Aufnahme`);
    const limit = Math.min(lines[i + 1]?.at ?? LEN[track], SCENES[track].find((e) => e > l.at));
    check(l.at + d <= limit, `${track}/${l.id}: ${l.at.toFixed(1)}–${(l.at + d).toFixed(2)} s, Grenze ${limit} s`);
  });
}

console.log("Exporte");
const EXPECT = { Hauptfilm: 75, Recruiting: 20, Brand: 30, Performance: 15 };
const files = existsSync("output") ? readdirSync("output").filter((f) => f.endsWith(".mp4") && !f.includes("Abnahme")) : [];
check(files.length === 8, `${files.length} von 8 Dateien vorhanden`);
for (const f of files) {
  const p = `output/${f}`;
  const info = JSON.parse(spawnSync("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", p], { encoding: "utf8" }).stdout);
  const v = info.streams.find((s) => s.codec_type === "video");
  const a = info.streams.find((s) => s.codec_type === "audio");
  const want = f.includes("9x16") ? "1080x1920" : "1920x1080";
  const secs = EXPECT[Object.keys(EXPECT).find((k) => f.includes(k))];
  console.log(f, `${(info.format.size / 1e6).toFixed(1)} MB`);
  check(`${v.width}x${v.height}` === want && v.r_frame_rate === "30/1" && v.pix_fmt === "yuv420p", `Bild ${v.width}x${v.height}, ${v.r_frame_rate} fps, ${v.codec_name} ${v.pix_fmt}`);
  check(Number(v.nb_frames) === secs * 30, `${v.nb_frames} Bilder = ${secs} s`);
  check(a?.sample_rate === "48000" && a.channels === 2 && Math.abs(a.duration - secs) < 0.05, `Ton ${a?.codec_name} ${a?.sample_rate} Hz stereo, ${Number(a?.duration).toFixed(2)} s`);
  const e = sh("ffmpeg", ["-hide_banner", "-nostats", "-i", p, "-vn", "-af", "ebur128=peak=true:framelog=quiet", "-f", "null", "-"]);
  const I = Number(e.match(/I:\s+(-?[\d.]+) LUFS/)[1]);
  const tp = Number(e.match(/Peak:\s+(-?[\d.]+) dBFS/)[1]);
  check(Math.abs(I + 14) <= 1.2 && tp <= -0.8, `Lautheit ${I} LUFS, True Peak ${tp} dBTP`);
  const black = [...sh("ffmpeg", ["-hide_banner", "-nostats", "-i", p, "-an", "-vf", "scale=160:-2,blackdetect=d=0.2:pix_th=0.06:pic_th=0.995", "-f", "null", "-"]).matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)].map((m) => `${(+m[1]).toFixed(1)}–${(+m[2]).toFixed(1)}`);
  console.log(`  Info   Schwarzphasen (s): ${black.join(", ") || "keine"}`);
}
console.log(bad ? `\n${bad} Prüfung(en) fehlgeschlagen` : "\nAlle Prüfungen bestanden");
process.exit(bad ? 1 : 0);
