import { requireUser } from "@/lib/auth";
import { LauflisteMap } from "./map";

export const metadata = { title: "Laufliste" };

export default async function Page() {
  const user = await requireUser();
  return <LauflisteMap admin={user.permissions.has("settings.manage")} />;
}
