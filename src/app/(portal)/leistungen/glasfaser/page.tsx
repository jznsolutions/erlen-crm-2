import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";

// Der Screenshot-Abgleich ist durch die Laufliste (Meldung an der Tür) und den E.ON-Abgleich ersetzt.
export default async function Page() {
  const user = await requireUser();
  redirect(user.permissions.has("laufliste.manage") ? "/leistungen/eon-abgleich" : "/laufliste");
}
