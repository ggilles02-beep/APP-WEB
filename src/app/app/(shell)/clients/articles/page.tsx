import { FUSEAU } from "@/lib/fuseau";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import Link from "next/link";
import { and, desc, eq, ilike, inArray, isNotNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { readFilters } from "@/lib/encaissements";
import { betweenDays } from "@/lib/periode";
import { ChoixCaisse } from "@/components/ChoixCaisse";
import { ChoixEtablissements } from "@/components/ChoixEtablissements";
import { perimetreVentes, ticketsDuPerimetre } from "@/lib/ventes-perimetre";
import { PeriodFilter } from "@/components/PeriodFilter";

// Articles achetés par les clients identifiés, sur une période.
export default async function ArticlesAchetes({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant, d } = await requireRight("clients");
  const sp = await searchParams;
  const f = readFilters(sp);
  const q = (sp.q ?? "").trim();
  const s = schema.sales;
  const l = schema.saleLines;
  const conds = [eq(s.tenantId, tenant.id), isNotNull(s.customerId), betweenDays(s.createdAt, f.from, f.to)];
  const per = await perimetreVentes(tenant.settings, d, sp.etab, sp.caisse);
  const ids = await ticketsDuPerimetre(tenant.id, tenant.settings, per, f.from, f.to);
  if (ids) conds.push(ids.length ? inArray(s.id, ids) : sql`false`);
  if (q) conds.push(ilike(schema.customers.name, `%${q}%`));
  const rows = await db
    .select({
      customerId: schema.customers.id,
      customer: schema.customers.name,
      label: l.label,
      qty: sql<number>`sum(${l.quantity})::float`,
      total: sql<number>`sum(${l.totalCents})::int`,
      last: sql<Date>`max(${s.createdAt})`,
    })
    .from(l)
    .innerJoin(s, eq(s.id, l.saleId))
    .innerJoin(schema.customers, eq(schema.customers.id, s.customerId))
    .where(and(...conds))
    .groupBy(schema.customers.id, schema.customers.name, l.label)
    .orderBy(schema.customers.name, desc(sql`sum(${l.totalCents})`));

  return (
    <>
      <h1>Articles achetés par les clients</h1>
      <PeriodFilter base="/app/clients/articles" from={f.from} to={f.to} search={q} searchLabel="Client" assist="client">
        {per.autres && <ChoixEtablissements options={per.visibles} value={per.choix} />}
        <ChoixCaisse caisses={per.caisses} value={per.caisse} />
      </PeriodFilter>
      <ZoneAjustee>
        <table className="list">
          <thead><tr><th>Client</th><th>Article</th><th className="num">Quantité</th><th className="num">Total</th><th>Dernier achat</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.customerId + r.label}>
                <td><Link href={`/app/clients/fiche?id=${r.customerId}`}>{r.customer}</Link></td>
                <td>{r.label}</td>
                <td className="num">{r.qty.toLocaleString("fr-FR")}</td>
                <td className="num">{euros(r.total)}</td>
                <td>{new Date(r.last).toLocaleDateString("fr-FR", { timeZone: FUSEAU })}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={5} className="muted">Aucun achat de client identifié sur cette période.</td></tr>}
          </tbody>
          {rows.length > 0 && (
            <tfoot className="tc-pied"><tr>
              <td>Total</td><td />
              <td className="num">{rows.reduce((a, r) => a + r.qty, 0).toLocaleString("fr-FR")}</td>
              <td className="num">{euros(rows.reduce((a, r) => a + r.total, 0))}</td>
              <td />
            </tr></tfoot>
          )}
        </table>
      </ZoneAjustee>
    </>
  );
}
