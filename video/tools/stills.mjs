// Standbilder zur Sichtprüfung:  node tools/stills.mjs <ordner> <composition> <sek,sek,...> [scale] [props-json]
import { bundle } from "@remotion/bundler";
import { openBrowser, renderStill, selectComposition } from "@remotion/renderer";
import path from "node:path";

const [out, id, times, scale = "0.5", props = "{}"] = process.argv.slice(2);
const browserExecutable = process.env.REMOTION_BROWSER;
const serveUrl = await bundle({ entryPoint: path.resolve("src/index.ts"), publicDir: path.resolve("public") });
const puppeteerInstance = await openBrowser("chrome", { browserExecutable });
const inputProps = JSON.parse(props);
const composition = await selectComposition({ serveUrl, id, puppeteerInstance, inputProps });
for (const t of times.split(",")) {
  await renderStill({ serveUrl, composition, puppeteerInstance, inputProps, frame: Math.min(composition.durationInFrames - 1, Math.round(t * 30)), output: path.join(out, `${id}-${t.padStart(5, "0")}.jpg`), imageFormat: "jpeg", jpegQuality: 85, scale: Number(scale) });
}
await puppeteerInstance.close({ silent: true });
