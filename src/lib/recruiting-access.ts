import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

/**
 * Darf die angemeldete Person die Seite „HV-Aufbau“ sehen? Entscheidet die Datenbank über eine
 * eigene Liste – die Administrator-Rolle reicht nicht. Vor dem Datenbank-Update: nein.
 */
export const hasRecruitingAccess = cache(async (): Promise<boolean> => {
  const { data } = await (await createClient()).rpc("recruiting_access");
  return data === true;
});
