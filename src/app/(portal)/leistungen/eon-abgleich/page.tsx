import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth";
import { getAreas } from "@/lib/areas";
import { todayBerlin } from "@/lib/dates";
import { formatDate } from "@/lib/format";
import { getTarife, getVerkaeufer } from "@/lib/laufliste-queries";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, PageHeader } from "@/components/ui/misc";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { EonAbgleich } from "@/components/laufliste/eon-abgleich";

export const metadata: Metadata = { title: "E.ON-Abgleich" };

const TAGE_AUFFAELLIG = 45;

export default async function Page() {
  await requirePermission("laufliste.manage");
  const supabase = await createClient();
  const today = todayBerlin();
  const [areas, { data: wartend, error }] = await Promise.all([
    getAreas(),
    supabase
      .from("laufliste_vertraege")
      .select("id, nr, verkauft_von, verkauft_am, laufliste_adressen!inner(name, einheiten, laufliste_einheiten(nr, vorname, nachname)), performance_records!inner(status)")
      .eq("aktiv", true)
      .eq("performance_records.status", "eingereicht")
      .order("verkauft_am")
      .limit(500),
  ]);
  const glasfaser = areas.find((a) => a.key === "glasfaser");
  if (error || !glasfaser) {
    return (
      <div>
        <PageHeader title="E.ON-Abgleich" />
        <Alert tone="warning">Diese Funktion ist nach dem nächsten Datenbank-Update verfügbar (Einrichtungsseite).</Alert>
      </div>
    );
  }
  const [tarife, people] = await Promise.all([getTarife(glasfaser.id), getVerkaeufer(glasfaser.id)]);
  const name = new Map(people.map((p) => [p.id, p.name]));
  const kunde = (e: { nr: number; vorname: string | null; nachname: string | null }[], nr: number) => { const x = e.find((y) => y.nr === nr); return [x?.vorname, x?.nachname].filter(Boolean).join(" "); };
  const tage = (d: string) => Math.round((Date.parse(today) - Date.parse(d)) / 86_400_000);
  return (
    <div className="space-y-6">
      <PageHeader title="E.ON-Abgleich" description="Einmal im Monat die Liste hochladen: Gemeldete Verträge werden bestätigt, Stornos gebucht und Abweichungen angezeigt." />
      <Card>
        <CardContent className="pt-5"><EonAbgleich people={people} tarife={tarife} today={today} /></CardContent>
      </Card>
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Wartet auf E.ON ({wartend.length})</CardTitle>
            <CardDescription>Von der Laufliste gemeldet, aber noch in keiner E.ON-Liste. Zählt im Ranking, noch nicht für die Provision.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {wartend.length ? (
            <div className="max-h-96 overflow-auto rounded-xl border border-white/10">
              <Table>
                <THead><tr><TH>Verkauft am</TH><TH>Kunde</TH><TH>Verkäufer</TH></tr></THead>
                <TBody>
                  {wartend.map((w) => (
                    <TR key={w.id}>
                      <TD className="whitespace-nowrap">{formatDate(w.verkauft_am)}{tage(w.verkauft_am) > TAGE_AUFFAELLIG ? <Badge variant="warning" className="ml-2">{tage(w.verkauft_am)} Tage</Badge> : null}</TD>
                      <TD><span className="block font-medium">{kunde(w.laufliste_adressen.laufliste_einheiten, w.nr)}</span>{w.laufliste_adressen.name}{w.laufliste_adressen.einheiten > 1 ? ` (Einheit ${w.nr})` : ""}</TD>
                      <TD>{(w.verkauft_von && name.get(w.verkauft_von)) || "–"}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
          ) : <p className="text-sm text-muted-foreground">Nichts offen.</p>}
        </CardContent>
      </Card>
    </div>
  );
}
