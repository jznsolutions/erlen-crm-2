"use client";
import { ActionForm, ConfirmAction, SubmitButton } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { decideBudget, setSpent } from "@/app/(portal)/hv-aufbau/actions";

export function BudgetDecision({ id, title, amount }: { id: string; title: string; amount: string }) {
  return (
    <div className="flex gap-2">
      <ConfirmAction action={decideBudget} hidden={{ id, decision: "ja" }} title="Ausgabe freigeben?" description={`${title}: ${amount}`} confirmLabel="Freigeben" tone="success" trigger={<Button size="sm" variant="success">Freigeben</Button>} />
      <ConfirmAction action={decideBudget} hidden={{ id, decision: "nein" }} title="Ausgabe ablehnen?" description={`${title}: ${amount}`} confirmLabel="Ablehnen" tone="danger" trigger={<Button size="sm" variant="secondary">Ablehnen</Button>} />
    </div>
  );
}

export function SpentForm({ id, title, cents }: { id: string; title: string; cents: number }) {
  return (
    <ActionForm action={setSpent} className="mt-2">
      <input type="hidden" name="id" value={id} />
      <div className="flex flex-wrap items-center gap-2">
        <Input key={cents} name="amount" inputMode="decimal" defaultValue={cents ? (cents / 100).toFixed(2).replace(".", ",") : ""} placeholder="Bezahlt in €" aria-label={`Bezahlter Betrag für ${title}`} className="h-9 w-32" />
        <SubmitButton size="sm" variant="secondary">Eintragen</SubmitButton>
      </div>
    </ActionForm>
  );
}
