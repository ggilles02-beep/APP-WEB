import { FUSEAU } from "@/lib/fuseau";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import Link from "next/link";
import { and, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { ChoixCaisse } from "@/components/ChoixCaisse";
import { ChoixEtablissements } from "@/components/ChoixEtablissements";
import { perimetreVentes, ticketsDuPerimetre } from "@/lib/ventes-perimetre";
import { todayParis } from "@/lib/encaissements";

export default async function ClientsTableau({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant, d } = await requireRight("clients");
  const sp = await searchParams;
  const c = schema.customers;
  const s = schema.sales;
  const month = new Date(Date.now() - 30 * 86400_000);
  const per = await perimetreVentes(tenant.settings, d, sp.etab, sp.caisse);
  const fin = todayParis();
  const debut = new Date(Date.now() - 30 * 86400_000).toLocaleDateString("sv-SE", { timeZone: FUSEAU });
  const ids = await ticketsDuPerimetre(tenant.id, tenant.settings, per, debut, fin);
  const dansEtab = ids ? (ids.length ? inArray(s.id, ids) : sql`false`) : undefined;
  const [counts] = await db
    .select({
      clients: sql<number>`count(*) filter (where ${c.status} = 'client')::int`,
      prospects: sql<number>`count(*) filter (where ${c.status} = 'prospect')::int`,
      nouveaux: sql<number>`count(*) filter (where ${c.createdAt} >= ${month})::int`,
      consent: sql<number>`count(*) filter (where ${c.marketingConsent})::int`,
    })
    .from(c)
    .where(and(eq(c.tenantId, tenant.id), eq(c.type, "client"), isNull(c.anonymizedAt)));
  const [share] = await db
    .select({
      all: sql<number>`count(*)::int`,
      withCustomer: sql<number>`count(${s.customerId})::int`,
      caClients: sql<number>`coalesce(sum(${s.totalCents}) filter (where ${s.customerId} is not null),0)::int`,
    })
    .from(s)
    .where(and(eq(s.tenantId, tenant.id), gte(s.createdAt, month), isNull(s.cancelsSaleId), dansEtab));
  const top = await db
    .select({ id: c.id, name: c.name, total: sql<number>`sum(${s.totalCents})::int`, visits: sql<number>`count(*)::int` })
    .from(s)
    .innerJoin(c, eq(c.id, s.customerId))
    .where(and(eq(s.tenantId, tenant.id), gte(s.createdAt, month), dansEtab))
    .groupBy(c.id, c.name)
    .orderBy(desc(sql`sum(${s.totalCents})`))
    .limit(10);

  return (
    <>
      <h1>Tableau de bord clients</h1>
      {per.autres && (
        <form data-filtres className="card row filtres" style={{ marginBottom: ".5rem", alignItems: "flex-end" }}>
          <ChoixEtablissements options={per.visibles} value={per.choix} />
          <ChoixCaisse caisses={per.caisses} value={per.caisse} />
        </form>
      )}
      <div className="stats">
        <div className="card stat"><div className="muted">Clients</div><div className="value">{counts.clients}</div></div>
        <div className="card stat"><div className="muted">Prospects</div><div className="value">{counts.prospects}</div></div>
        <div className="card stat"><div className="muted">Nouveaux (30 jours)</div><div className="value">{counts.nouveaux}</div></div>
        <div className="card stat"><div className="muted">Acceptent les offres</div><div className="value">{counts.consent}</div></div>
        <div className="card stat">
          <div className="muted">Tickets avec client (30 j)</div>
          <div className="value">{share.all ? Math.round((share.withCustomer / share.all) * 100) : 0} %</div>
          <div className="muted">CA clients identifiés : {euros(share.caClients)}</div>
        </div>
      </div>
      <h2>Meilleurs clients sur 30 jours</h2>
      <ZoneAjustee>
        <table className="list">
          <thead><tr><th>Client</th><th className="num">Visites</th><th className="num">CA</th></tr></thead>
          <tbody>
            {top.map((t) => (
              <tr key={t.id}><td><Link href={`/app/clients/fiche?id=${t.id}`}>{t.name}</Link></td><td className="num">{t.visits}</td><td className="num">{euros(t.total)}</td></tr>
            ))}
            {!top.length && <tr><td colSpan={3} className="muted">Aucune vente rattachée à un client sur 30 jours.</td></tr>}
          </tbody>
        </table>
      </ZoneAjustee>
    </>
  );
}
