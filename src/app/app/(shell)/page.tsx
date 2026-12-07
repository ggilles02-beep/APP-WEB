import Link from "next/link";
import { and, eq, gte, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { METIERS } from "@/lib/metiers";
import { buildModules } from "@/lib/navigation";
import { euros } from "@/lib/money";
import { todayParis } from "@/lib/encaissements";

export default async function Accueil() {
  const { user, tenant } = await requireUser();
  const modules = buildModules(tenant.metier, tenant.settings, user.role === "gerant");
  const s = schema.sales;
  const [today] = await db
    .select({ count: sql<number>`count(*)::int`, total: sql<number>`coalesce(sum(${s.totalCents}),0)::int` })
    .from(s)
    .where(and(eq(s.tenantId, tenant.id), gte(s.createdAt, sql`(${todayParis()}::date)::timestamp AT TIME ZONE 'Europe/Paris'`)));
  const date = new Date().toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" });

  return (
    <>
      <div className="home-head card">
        <div className="shop">{tenant.name}</div>
        <div className="muted">{METIERS[tenant.metier]?.icon} {METIERS[tenant.metier]?.label}</div>
        <div className="muted">Connecté : {user.name} — {date}</div>
        <div style={{ marginTop: ".6rem" }}>
          Aujourd&apos;hui : <b>{euros(today.total)}</b> <span className="muted">({today.count} ticket(s))</span>
        </div>
      </div>
      <div className="tiles">
        {modules.map((m, i) => (
          <Link key={m.key} href={m.home} className={`tile ${i === 0 ? "primary" : ""}`}>
            <span className="ico">{m.icon}</span>
            <b>{m.label}</b>
            <span className="muted">{m.description}</span>
          </Link>
        ))}
      </div>
    </>
  );
}
