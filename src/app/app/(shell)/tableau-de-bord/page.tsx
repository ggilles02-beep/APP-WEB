import { FUSEAU } from "@/lib/fuseau";
import Link from "next/link";
import { and, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { ChoixCaisse } from "@/components/ChoixCaisse";
import { ChoixEtablissements } from "@/components/ChoixEtablissements";
import { perimetreVentes, ticketsDuPerimetre } from "@/lib/ventes-perimetre";
import { todayParis } from "@/lib/encaissements";

export default async function Dashboard({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant, d } = await requireRight("gestion");
  const sp = await searchParams;
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const s = schema.sales;
  const per = await perimetreVentes(tenant.settings, d, sp.etab, sp.caisse);
  const jour = todayParis();
  const ids = await ticketsDuPerimetre(tenant.id, tenant.settings, per, jour, jour);
  const dansEtab = ids ? (ids.length ? inArray(s.id, ids) : sql`false`) : undefined;
  const [today] = await db
    .select({ count: sql<number>`count(*)::int`, total: sql<number>`coalesce(sum(${s.totalCents}),0)::int` })
    .from(s)
    .where(and(eq(s.tenantId, tenant.id), gte(s.createdAt, startOfDay)));
  const [open] = await db
    .select({ count: sql<number>`count(*)::int`, total: sql<number>`coalesce(sum(${s.totalCents}),0)::int` })
    .from(s)
    .where(and(eq(s.tenantId, tenant.id), isNull(s.closureId)));

  const top = await db
    .select({
      label: schema.saleLines.label,
      qty: sql<number>`sum(${schema.saleLines.quantity})`,
      total: sql<number>`sum(${schema.saleLines.totalCents})::int`,
    })
    .from(schema.saleLines)
    .innerJoin(s, eq(s.id, schema.saleLines.saleId))
    .where(and(eq(s.tenantId, tenant.id), gte(s.createdAt, startOfDay), dansEtab))
    .groupBy(schema.saleLines.label)
    .orderBy(desc(sql`sum(${schema.saleLines.totalCents})`))
    .limit(5);

  const recent = await db.query.sales.findMany({
    where: and(eq(s.tenantId, tenant.id), dansEtab),
    orderBy: desc(s.createdAt),
    limit: 8,
  });

  return (
    <>
      <h1>Tableau de bord</h1>
      {per.autres && (
        <form data-filtres className="card row filtres" style={{ marginBottom: ".5rem", alignItems: "flex-end" }}>
          <ChoixEtablissements options={per.visibles} value={per.choix} />
          <ChoixCaisse caisses={per.caisses} value={per.caisse} />
        </form>
      )}
      <div className="stats">
        <div className="card stat">
          <div className="muted">Chiffre d&apos;affaires du jour</div>
          <div className="value">{euros(today.total)}</div>
        </div>
        <div className="card stat">
          <div className="muted">Ventes du jour</div>
          <div className="value">{today.count}</div>
        </div>
        <div className="card stat">
          <div className="muted">Panier moyen</div>
          <div className="value">{euros(today.count ? Math.round(today.total / today.count) : 0)}</div>
        </div>
        <div className="card stat">
          <div className="muted">Depuis la dernière clôture</div>
          <div className="value">{euros(open.total)}</div>
          <div className="muted">{open.count} vente(s)</div>
        </div>
      </div>

      <div className="grid2" style={{ gap: "1.5rem" }}>
        <div>
          <h2>Meilleures ventes du jour</h2>
          <table className="list">
            <thead><tr><th>Article</th><th className="num">Qté</th><th className="num">Total</th></tr></thead>
            <tbody>
              {top.map((t) => (
                <tr key={t.label}><td>{t.label}</td><td className="num">{Number(t.qty).toLocaleString("fr-FR")}</td><td className="num">{euros(t.total)}</td></tr>
              ))}
              {!top.length && <tr><td colSpan={3} className="muted">Aucune vente aujourd&apos;hui. <Link href="/app/caisse">Ouvrir la caisse</Link></td></tr>}
            </tbody>
          </table>
        </div>
        <div>
          <h2>Dernières ventes</h2>
          <table className="list">
            <thead><tr><th>Ticket</th><th>Heure</th><th className="num">Montant</th></tr></thead>
            <tbody>
              {recent.map((r) => (
                <tr key={r.id}>
                  <td><Link href={`/app/ventes/${r.id}`}>N° {r.number}</Link></td>
                  <td>{r.createdAt.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: FUSEAU })}</td>
                  <td className="num">{euros(r.totalCents)}</td>
                </tr>
              ))}
              {!recent.length && <tr><td colSpan={3} className="muted">Aucune vente pour l&apos;instant.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
