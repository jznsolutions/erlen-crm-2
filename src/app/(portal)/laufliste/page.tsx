import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { getAreas } from "@/lib/areas";
import { todayBerlin } from "@/lib/dates";
import { getTarife, getVerkaeufer } from "@/lib/laufliste-queries";
import { createClient } from "@/lib/supabase/server";
import { Alert, PageHeader } from "@/components/ui/misc";
import { LauflisteView } from "@/components/laufliste/laufliste-view";

export const metadata: Metadata = { title: "Laufliste" };

export default async function Page({ searchParams }: { searchParams: Promise<{ adresse?: string }> }) {
  const { adresse } = await searchParams;
  const user = await requireUser();
  const leitung = user.permissions.has("laufliste.manage");
  const supabase = await createClient();
  const [{ error }, areas] = await Promise.all([supabase.from("laufliste_adressen").select("id, laufliste_termine(id)").limit(1), getAreas()]);
  const glasfaser = areas.find((a) => a.key === "glasfaser");
  if (error || !glasfaser) {
    return (
      <div>
        <PageHeader title="Laufliste" />
        <Alert tone="warning">Die Laufliste ist nach dem nächsten Datenbank-Update wieder verfügbar (Einrichtungsseite).</Alert>
      </div>
    );
  }
  const [tarife, people] = await Promise.all([getTarife(glasfaser.id), leitung ? getVerkaeufer(glasfaser.id) : Promise.resolve([])]);
  return (
    <div>
      <PageHeader
        title="Laufliste"
        description={leitung ? "Listen hochladen, Gebiete auf der Karte einzeichnen und an dein Team verteilen." : "Deine Potenziale. Antippen, Ergebnis festhalten, Vertrag melden – fertig."}
      />
      <LauflisteView key={adresse} startAdresse={adresse} leitung={leitung} me={user.id} people={people} tarife={tarife} today={todayBerlin()} />
    </div>
  );
}
