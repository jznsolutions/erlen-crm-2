import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const config = [
  ...nextVitals,
  ...nextTs,
  { ignores: [".next/**", "node_modules/**", "src/lib/database.types.ts", "playwright-report/**", "test-results/**", "public/ocr/**", "public/maplibre/**", "video/**"] },
];
export default config;
