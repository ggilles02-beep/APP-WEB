import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { METIERS } from "@/lib/metiers";
import { logout } from "@/app/(auth)/actions";

export default async function ShellLayout({ children }: { children: React.ReactNode }) {
  const { user, tenant } = await requireUser();
  const m = tenant.settings.modules;
  const isManager = user.role === "gerant";
  return (
    <div className="shell">
      <nav className="sidebar">
        <div className="brand">
          {METIERS[tenant.metier]?.icon} {tenant.name}
          <small>{METIERS[tenant.metier]?.label}</small>
        </div>
        <Link href="/app/caisse" style={{ background: "#4f46e5", color: "#fff", fontWeight: 600 }}>
          💳 Ouvrir la caisse
        </Link>
        <Link href="/app">📊 Tableau de bord</Link>
        <Link href="/app/encaissements">💶 Encaissements</Link>
        <Link href="/app/ventes">🧾 Ventes</Link>
        <Link href="/app/articles">📦 Articles</Link>
        {m.clients && <Link href="/app/clients">👤 Clients</Link>}
        <Link href="/app/cloture">🔒 Clôture de caisse</Link>
        {isManager && <Link href="/app/equipe">👥 Équipe</Link>}
        {isManager && <Link href="/app/parametres">⚙️ Paramètres</Link>}
        <div className="bottom">
          {user.name} ({user.role === "gerant" ? "gérant" : "vendeur"})
          <form action={logout}>
            <button>Se déconnecter</button>
          </form>
        </div>
      </nav>
      <main className="main">{children}</main>
    </div>
  );
}
