"use client";
import { useState } from "react";
import { ActionForm, ConfirmAction, SubmitButton } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { decideBudget, setSpent } from "@/app/(portal)/hv-aufbau/actions";

export function BudgetDecision({ id, title, amount }: { id: string; title: string; amount: string }) {
  return (
    <div className="mt-3 grid grid-cols-2 gap-2">
      <ConfirmAction action={decideBudget} hidden={{ id, decision: "nein" }} title="Ausgabe ablehnen?" description={`${title}: ${amount}`} confirmLabel="Ablehnen" tone="danger" trigger={<Button variant="secondary" className="h-11">Ablehnen</Button>} />
      <ConfirmAction action={decideBudget} hidden={{ id, decision: "ja" }} title="Ausgabe freigeben?" description={`${title}: ${amount}`} confirmLabel="Freigeben" tone="success" trigger={<Button variant="success" className="h-11">Freigeben</Button>} />
    </div>
  );
}

export function SpentButton({ id, title, cents }: { id: string; title: string; cents: number }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button variant="secondary" className="h-11 shrink-0" aria-label={`Bezahlten Betrag für ${title} ${cents ? "ändern" : "eintragen"}`}>{cents ? "Ändern" : "Bezahlt?"}</Button></DialogTrigger>
      <DialogContent title="Was hat es gekostet?" description={title}>
        <ActionForm action={setSpent} onSuccess={() => setOpen(false)} className="space-y-4">
          <input type="hidden" name="id" value={id} />
          <Field label="Betrag in Euro" htmlFor="hv-amount"><Input id="hv-amount" name="amount" inputMode="decimal" placeholder="12,99" defaultValue={cents ? (cents / 100).toFixed(2).replace(".", ",") : ""} /></Field>
          <SubmitButton className="h-11 w-full">Speichern</SubmitButton>
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}
