import { Suspense } from "react";
import { cookies } from "next/headers";
import { setAffichage } from "./affichage-actions";
import { requireUser } from "@/lib/auth";
import { METIERS } from "@/lib/metiers";
import { buildModules } from "@/lib/navigation";
import AppChrome from "@/components/Sidebar";
import { logout } from "@/app/(auth)/actions";

export default async function ShellLayout({ children }: { children: React.ReactNode }) {
  const { user, tenant, d, niveau } = await requireUser();
  const modules = buildModules(tenant.metier, tenant.settings, d);
  // Affichage compact : choix de l'utilisateur sur cet appareil, sinon réglage par défaut du gérant (compact).
  const pref = (await cookies()).get("affichage")?.value;
  const compact = pref ? pref === "compact" : tenant.settings.company?.affichageCompact !== false;
  const today = new Date().toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", weekday: "long", day: "numeric", month: "long" });
  return (
    <Suspense>
      <AppChrome
        modules={modules}
        shopName={tenant.name}
        metierLabel={METIERS[tenant.metier]?.label ?? ""}
        userName={user.name}
        role={d.profil.label}
        lecture={niveau === "voir"}
        today={today}
        logout={logout}
        compact={compact}
        setAffichage={setAffichage}
      >
        {children}
      </AppChrome>
    </Suspense>
  );
}
