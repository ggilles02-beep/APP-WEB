import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { METIERS } from "@/lib/metiers";
import { buildModules } from "@/lib/navigation";
import AppChrome from "@/components/Sidebar";
import { logout } from "@/app/(auth)/actions";

export default async function ShellLayout({ children }: { children: React.ReactNode }) {
  const { user, tenant } = await requireUser();
  const modules = buildModules(tenant.metier, tenant.settings, user.role === "gerant");
  const today = new Date().toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", weekday: "long", day: "numeric", month: "long" });
  return (
    <Suspense>
      <AppChrome
        modules={modules}
        shopName={tenant.name}
        metierLabel={METIERS[tenant.metier]?.label ?? ""}
        userName={user.name}
        role={user.role}
        today={today}
        logout={logout}
      >
        {children}
      </AppChrome>
    </Suspense>
  );
}
