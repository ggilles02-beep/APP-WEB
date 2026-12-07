import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { METIERS } from "@/lib/metiers";
import { buildModules } from "@/lib/navigation";
import Sidebar from "@/components/Sidebar";
import { logout } from "@/app/(auth)/actions";

export default async function ShellLayout({ children }: { children: React.ReactNode }) {
  const { user, tenant } = await requireUser();
  const modules = buildModules(tenant.metier, tenant.settings, user.role === "gerant");
  const today = new Date().toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return (
    <div className="shell">
      <nav className="sidebar">
        <div className="brand">
          {METIERS[tenant.metier]?.icon} {tenant.name}
          <small>{METIERS[tenant.metier]?.label}</small>
        </div>
        <Suspense>
          <Sidebar modules={modules} />
        </Suspense>
        <div className="bottom">
          {user.name} ({user.role === "gerant" ? "gérant" : "vendeur"})
          <form action={logout}>
            <button>Se déconnecter</button>
          </form>
        </div>
      </nav>
      <div className="main-wrap">
        <header className="topbar">
          <b>{tenant.name}</b>
          <span className="muted">{METIERS[tenant.metier]?.label}</span>
          <span className="spacer" />
          <span className="muted" style={{ textTransform: "capitalize" }}>{today}</span>
        </header>
        <main className="main">{children}</main>
      </div>
    </div>
  );
}
