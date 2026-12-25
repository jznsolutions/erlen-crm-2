// Export aller Fassungen nach output/ inkl. Lautheitsnormierung (-14 LUFS, max. -1,5 dBTP).
//   npm run render                      alle acht Fassungen
//   npm run render -- Main-9x16         nur bestimmte
//   npm run render -- Main-16x9 --labels --scale=0.5   Abnahmeversion mit Platzhalter-Kennzeichnung
import { bundle } from "@remotion/bundler";
import { getCompositions, renderMedia } from "@remotion/renderer";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const ids = args.filter((a) => !a.startsWith("--"));
const opt = (n) => args.find((a) => a.startsWith(`--${n}`))?.split("=")[1];
const labels = args.includes("--labels");
const scale = Number(opt("scale") ?? 1);
const NAMES = { Main: "Hauptfilm_75s", Recruiting: "Recruiting-Reel_20s", Brand: "Brand-Reel_30s", Performance: "Performance-Ad_15s" };
const out = path.resolve("output");
mkdirSync(out, { recursive: true });

const browserExecutable = process.env.REMOTION_BROWSER;
const inputProps = labels ? { placeholderLabels: true } : {};
const serveUrl = await bundle({ entryPoint: path.resolve("src/index.ts"), publicDir: path.resolve("public") });
const comps = (await getCompositions(serveUrl, { browserExecutable, inputProps })).filter((c) => !ids.length || ids.includes(c.id));

for (const composition of comps) {
  const [film, format] = composition.id.split("-");
  const file = path.join(out, `ERLEN_${NAMES[film]}_${format}${labels ? "_Abnahme" : ""}.mp4`);
  const raw = `${file}.raw.mp4`;
  const t0 = Date.now();
  let last = 0;
  await renderMedia({
    serveUrl, composition, inputProps, browserExecutable, scale, codec: "h264", crf: labels ? 24 : 19, x264Preset: "medium", pixelFormat: "yuv420p", colorSpace: "bt709",
    imageFormat: "jpeg", jpegQuality: 92, audioBitrate: "320k", outputLocation: raw, concurrency: Number(process.env.CONCURRENCY ?? 4), logLevel: "error", timeoutInMilliseconds: 120000,
    onProgress: ({ progress }) => {
      if (progress - last >= 0.1) console.log(composition.id, `${Math.round((last = progress) * 100)} %`);
    },
  });
  const target = "loudnorm=I=-14:TP=-1.5:LRA=11";
  const m = JSON.parse(spawnSync("ffmpeg", ["-hide_banner", "-i", raw, "-vn", "-af", `${target}:print_format=json`, "-f", "null", "-"], { encoding: "utf8" }).stderr.match(/\{[^{}]*\}\s*$/)[0]);
  const af = `${target}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true,aresample=48000,atrim=end=${composition.durationInFrames / composition.fps}`;
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", raw, "-c:v", "copy", "-af", af, "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", file]);
  rmSync(raw);
  console.log("FERTIG", path.relative(process.cwd(), file), `${Math.round((Date.now() - t0) / 1000)} s`);
}
