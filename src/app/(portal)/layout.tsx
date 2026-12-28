import { OHNE_LAUFLISTE } from "@/lib/performance-filters";
import type { Metadata } from "next";
import Link from "next/link";
import { Bell } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { hasRecruitingAccess } from "@/lib/recruiting-access";
import { createClient } from "@/lib/supabase/server";
import { signedUrl } from "@/lib/storage";
import { NAV, type NavSection } from "@/components/layout/nav";
import { MobileNav, Sidebar } from "@/components/layout/sidebar";
import { UserMenu } from "@/components/layout/user-menu";
import { MoneyToggle } from "@/components/money-toggle";
import { BackButton } from "@/components/layout/back-button";
import { quoteForDay } from "@/lib/daily-quote";
import { todayBerlin } from "@/lib/dates";

export const metadata: Metadata = {
  title: { default: "ERLEN Portal", template: "%s · ERLEN Portal" },
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
};

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const supabase = await createClient();

  // Menüpunkte nach Berechtigung filtern (nur Darstellung – Zugriff schützt der Server)
  // Spruch des Tages (jeden Tag ein anderer, für alle gleich)
  const quote = quoteForDay(todayBerlin());
  const [{ count: unread }, pendingApprovals, avatarUrl, hvAufbau] = await Promise.all([
    supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
    user.permissions.has("performance.approve")
      ? supabase.from("performance_records").select("id", { count: "exact", head: true }).eq("status", "eingereicht").or(OHNE_LAUFLISTE).neq("user_id", user.id)
      : Promise.resolve({ count: 0 }),
    signedUrl("avatars", user.avatarPath, 3600),
    hasRecruitingAccess(),
  ]);
  const sections: NavSection[] = NAV.map((s) => ({
    ...s,
    items: s.items.filter((i) => i.any === "all" || (i.any === "hv-aufbau" ? hvAufbau : i.any.some((p) => user.permissions.has(p)))),
  })).filter((s) => s.items.length > 0);
  const badges: Record<string, number> = { "/leistungen/freigaben": pendingApprovals.count ?? 0 };

  return (
    <div id="portal-root" data-money="hidden" className="portal-bg min-h-dvh">
      <Sidebar sections={sections} badges={badges} quote={quote} />
      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-white/[0.06] bg-background/60 px-4 backdrop-blur-xl sm:px-6">
          <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-[#818cf8]/50 to-transparent" />
          <MobileNav sections={sections} badges={badges} quote={quote} />
          <BackButton />
          <div className="flex-1" />
          <MoneyToggle />
          <Link href="/benachrichtigungen" className="relative inline-flex size-10 items-center justify-center rounded-full hover:bg-white/[0.06]" aria-label={`Benachrichtigungen${unread ? ` (${unread} ungelesen)` : ""}`}>
            <Bell className="size-5" />
            {unread ? (
              <span className="portal-pulse absolute right-1 top-1 min-w-4 rounded-full bg-gradient-to-r from-[#ff5f6d] to-[#ec4899] px-1 text-center text-[10px] font-bold leading-4 text-white tabular">
                {unread > 99 ? "99+" : unread}
              </span>
            ) : null}
          </Link>
          <UserMenu first={user.firstName} last={user.lastName} role={user.role.name} avatarUrl={avatarUrl} />
        </header>
        <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
