import Link from "next/link";
import { and, eq, gte, sql } from "drizzle-orm";
import { ChevronRight } from "lucide-react";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { buildModules } from "@/lib/navigation";
import { euros } from "@/lib/money";
import { todayParis } from "@/lib/encaissements";
import { Icon } from "@/components/Icon";

export default async function Accueil() {
  const { user, tenant } = await requireUser();
  const isManager = user.role === "gerant";
  const modules = buildModules(tenant.metier, tenant.settings, isManager);
  const s = schema.sales;
  const [today] = await db
    .select({ count: sql<number>`count(*)::int`, total: sql<number>`coalesce(sum(${s.totalCents}),0)::int` })
    .from(s)
    .where(and(eq(s.tenantId, tenant.id), gte(s.createdAt, sql`(${todayParis()}::date)::timestamp AT TIME ZONE 'Europe/Paris'`)));
  const hour = Number(new Date().toLocaleString("fr-FR", { timeZone: "Europe/Paris", hour: "numeric", hour12: false }));
  const firstName = user.name.split(/\s+/)[0];
  const avg = today.count ? Math.round(today.total / today.count) : 0;

  const quick = [
    { href: "/app/caisse", icon: "caisse", label: "Nouvelle vente" },
    { href: "/app/encaissements", icon: "reglements", label: "Encaissements du jour" },
    tenant.settings.modules.clients ? { href: "/app/clients/fiche", icon: "client", label: "Nouveau client" } : null,
    isManager ? { href: "/app/articles?edit=new", icon: "articles", label: "Nouvel article" } : null,
    { href: "/app/cloture", icon: "cloture", label: "Clôturer la journée" },
  ].filter((q): q is { href: string; icon: string; label: string } => q !== null);

  return (
    <>
      <div className="hello">
        <div>
          <h1>{hour >= 18 ? "Bonsoir" : "Bonjour"} {firstName} 👋</h1>
          <p>Voici l&apos;activité de {tenant.name} aujourd&apos;hui.</p>
        </div>
      </div>

      <div className="kpis">
        <div className="card kpi">
          <span className="bubble" style={{ "--mod": "#4f46e5" } as React.CSSProperties}><Icon name="ventes" size={24} /></span>
          <div><small>Chiffre d&apos;affaires du jour</small><b>{euros(today.total)}</b></div>
        </div>
        <div className="card kpi">
          <span className="bubble" style={{ "--mod": "#0891b2" } as React.CSSProperties}><Icon name="ticket" size={22} /></span>
          <div><small>Tickets</small><b>{today.count}</b></div>
        </div>
        <div className="card kpi">
          <span className="bubble" style={{ "--mod": "#db2777" } as React.CSSProperties}><Icon name="remise" size={22} /></span>
          <div><small>Panier moyen</small><b>{euros(avg)}</b></div>
        </div>
      </div>

      <p className="section-title">Modules</p>
      <div className="tiles">
        {modules.map((m, i) => (
          <Link key={m.key} href={m.home} className={`tile ${i === 0 ? "primary" : ""}`} style={{ "--mod": m.color } as React.CSSProperties}>
            <ChevronRight className="go" size={20} />
            <span className="bubble"><Icon name={m.icon} size={28} /></span>
            <b>{m.label}</b>
            <span className="muted">{m.description}</span>
          </Link>
        ))}
      </div>

      <p className="section-title">Raccourcis</p>
      <div className="quick">
        {quick.map((q) => (
          <Link key={q.href + q.label} href={q.href}><Icon name={q.icon} size={20} /> {q.label}</Link>
        ))}
      </div>
    </>
  );
}
