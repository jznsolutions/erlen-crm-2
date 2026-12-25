// CSV- oder Excel-Datei im Browser in eine Texttabelle umwandeln.
import { parsePastedTable } from "@/lib/partner-sync";

const cell = (v: unknown): string =>
  v instanceof Date
    ? new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }).format(v)
    : v == null ? "" : typeof v === "boolean" ? (v ? "Ja" : "Nein") : String(v);

export async function readTableFile(file: File): Promise<string[][]> {
  if (file.size > 15_000_000) throw new Error("Die Datei ist zu groß (max. 15 MB).");
  if (/\.xlsx$/i.test(file.name)) {
    const { readSheet } = await import("read-excel-file/browser");
    return ((await readSheet(file)) as unknown[][]).map((r) => r.map(cell));
  }
  if (/\.(csv|txt)$/i.test(file.name)) {
    const buf = await file.arrayBuffer();
    // Excel speichert CSV unter Windows oft nicht als UTF-8
    let text = new TextDecoder("utf-8").decode(buf);
    if (text.includes("\uFFFD")) text = new TextDecoder("windows-1252").decode(buf);
    return parsePastedTable(text);
  }
  throw new Error("Bitte eine CSV- oder Excel-Datei (.xlsx) wählen.");
}
