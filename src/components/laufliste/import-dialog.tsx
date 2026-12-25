"use client";
import { useState, useTransition } from "react";
import { Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { Alert } from "@/components/ui/misc";
import { parseLaufliste, type ImportZeile } from "@/lib/laufliste";
import { readTableFile } from "@/lib/table-file";
import { importAdressen } from "@/app/(portal)/laufliste/actions";

const PAKET = 300;

export function ImportDialog({ gebiete, onClose, onDone }: { gebiete: string[]; onClose: () => void; onDone: (gebiet: string) => Promise<void> }) {
  const [gebiet, setGebiet] = useState("");
  const [rows, setRows] = useState<ImportZeile[]>([]);
  const [datei, setDatei] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fertig, setFertig] = useState(0);
  const [pending, start] = useTransition();
  const name = gebiet.trim();
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent title="Laufliste hochladen" description="CSV oder Excel mit HA-ID, Adresse und Koordinaten. Nur die Leitung sieht die Liste, bis du sie verteilst.">
        <div className="space-y-4">
          <Field label="Name des Gebiets" htmlFor="imp-gebiet" hint={gebiete.includes(name) ? "Dieses Gebiet gibt es schon: Die Adressdaten werden aktualisiert. Zuweisungen, Namen und Verträge bleiben." : undefined}>
            <Input id="imp-gebiet" list="imp-gebiete" value={gebiet} maxLength={80} onChange={(e) => setGebiet(e.target.value)} placeholder="z. B. Siegen-Niederschelden" />
            <datalist id="imp-gebiete">{gebiete.map((g) => <option key={g} value={g} />)}</datalist>
          </Field>
          <Button asChild variant="secondary" className="w-full">
            <label className="cursor-pointer">
              <Upload />{datei || "Datei auswählen"}
              <input
                type="file"
                accept=".csv,.txt,.xlsx"
                className="sr-only"
                aria-label="Laufliste auswählen"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  setError(null);
                  setRows([]);
                  setDatei(f.name);
                  try {
                    setRows(parseLaufliste(await readTableFile(f)));
                  } catch (x) {
                    setError(x instanceof Error ? x.message : "Die Datei konnte nicht gelesen werden.");
                  }
                }}
              />
            </label>
          </Button>
          {rows.length ? <Alert tone="success">{rows.length} Adressen erkannt, z. B. {rows[0].strasse}, {rows[0].plz} {rows[0].ort}</Alert> : null}
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <Button
            size="lg"
            className="w-full"
            disabled={!rows.length || !name || pending}
            onClick={() =>
              start(async () => {
                setError(null);
                for (let i = 0; i < rows.length; i += PAKET) {
                  const r = await importAdressen(name, rows.slice(i, i + PAKET));
                  if (!r.ok) return setError(`${r.error}${i ? ` (${i} Adressen sind schon übernommen, du kannst die Datei einfach noch einmal hochladen.)` : ""}`);
                  setFertig(Math.min(rows.length, i + PAKET));
                }
                await onDone(name);
                toast.success(`${rows.length} Adressen hochgeladen`);
              })
            }
          >
            {pending ? <Loader2 className="animate-spin" /> : <Upload />}{pending ? `${fertig} von ${rows.length} …` : "Hochladen"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
