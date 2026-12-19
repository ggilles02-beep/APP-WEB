import { FUSEAU_SQL } from "@/lib/fuseau-sql";
import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requireManager } from "@/lib/auth";
import { euros } from "@/lib/money";
import { instantParis } from "@/lib/promotions";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import { ChoixCaisse } from "@/components/ChoixCaisse";
import { ChoixEtablissements } from "@/components/ChoixEtablissements";
import { perimetreVentes, ticketsDuPerimetre } from "@/lib/ventes-perimetre";

const valide = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : undefined);
type Ligne = { id: string; n: number; nom: string; tickets: number; qte: number; ca: number; remise: number };
type Art = { article: string; qte: number; ca: number; remise: number; tickets: number };

/** Ventes en promotion (GYL 10 déc.) : par promotion, tickets, quantités, chiffre d'affaires et remise accordée ; détail par article. */
export default async function AnalysePromos({ searchParams }: { searchParams: Promise<{ du?: string; au?: string; promo?: string; etab?: string; caisse?: string }> }) {
  const { tenant, d } = await requireManager();
  const sp = await searchParams;
  const jour = instantParis().jour;
  const du = valide(sp.du) ?? `${jour.slice(0, 8)}01`;
  const au0 = valide(sp.au) ?? jour;
  const au = au0 < du ? du : au0;
  // Établissements choisis (un, plusieurs ou tous).
  const per = await perimetreVentes(tenant.settings, d, sp.etab, sp.caisse);
  const ids = await ticketsDuPerimetre(tenant.id, tenant.settings, per, du, au);
  const dansEtab = ids ? (ids.length ? sql`and s.id in (${sql.join(ids.map((i) => sql`${i}::uuid`), sql`, `)})` : sql`and false`) : sql``;
  const periode = sql`s.created_at >= (${du}::date)::timestamp AT TIME ZONE ${FUSEAU_SQL} AND s.created_at < ((${au}::date + 1))::timestamp AT TIME ZONE ${FUSEAU_SQL} ${dansEtab}`;
  // Les tickets d'annulation portent des montants négatifs : ils se déduisent d'eux-mêmes.
  const res = await db.execute(sql`
    select p->>'id' as id, max((p->>'n')::int) as n, max(p->>'nom') as nom,
      count(distinct case when (p->>'cents')::int > 0 then s.id end) - count(distinct case when (p->>'cents')::int < 0 then s.id end) as tickets,
      coalesce(sum(sl.quantity), 0) as qte, coalesce(sum(sl.total_cents), 0) as ca, coalesce(sum((p->>'cents')::int), 0) as remise
    from sale_lines sl join sales s on s.id = sl.sale_id cross join lateral jsonb_array_elements(sl.promos) p
    where s.tenant_id = ${tenant.id} and sl.promos is not null and ${periode}
    group by p->>'id' order by remise desc`);
  const lignes: Ligne[] = (res.rows as Record<string, unknown>[]).map((r) => ({ id: String(r.id), n: Number(r.n), nom: String(r.nom), tickets: Number(r.tickets), qte: Number(r.qte), ca: Number(r.ca), remise: Number(r.remise) }));
  const promo = lignes.find((l) => l.id === sp.promo);
  const arts: Art[] = promo
    ? ((await db.execute(sql`
        select sl.label as article, coalesce(sum(sl.quantity), 0) as qte, coalesce(sum(sl.total_cents), 0) as ca, coalesce(sum((p->>'cents')::int), 0) as remise,
          count(distinct case when (p->>'cents')::int > 0 then s.id end) - count(distinct case when (p->>'cents')::int < 0 then s.id end) as tickets
        from sale_lines sl join sales s on s.id = sl.sale_id cross join lateral jsonb_array_elements(sl.promos) p
        where s.tenant_id = ${tenant.id} and sl.promos is not null and p->>'id' = ${promo.id} and ${periode}
        group by sl.label order by remise desc`)).rows as Record<string, unknown>[]).map((r) => ({ article: String(r.article), qte: Number(r.qte), ca: Number(r.ca), remise: Number(r.remise), tickets: Number(r.tickets) }))
    : [];
  const tot = lignes.reduce((a, l) => ({ tickets: a.tickets + l.tickets, qte: a.qte + l.qte, ca: a.ca + l.ca, remise: a.remise + l.remise }), { tickets: 0, qte: 0, ca: 0, remise: 0 });
  const pct = (remise: number, ca: number) => (ca + remise > 0 ? `${((remise * 100) / (ca + remise)).toFixed(1).replace(".", ",")} %` : "");
  const q = (x: Record<string, string>) => `?${new URLSearchParams({ du, au, ...(per.param ? { etab: per.param } : {}), ...(per.caisse ? { caisse: per.caisse } : {}), ...x }).toString()}`;
  return (
    <>
      <div className="row">
        <h1>Ventes en promotion</h1>
        <span className="spacer" />
        <Link className="btn" href="/app/ventes/promotions">Promotions</Link>
      </div>
      <form data-filtres className="card row filtres" style={{ width: "fit-content", flexWrap: "nowrap" }}>
        <div className="field"><label htmlFor="du">Du</label><input id="du" name="du" type="date" defaultValue={du} /></div>
        <div className="field"><label htmlFor="au">Au</label><input id="au" name="au" type="date" defaultValue={au} /></div>
        {per.autres && <ChoixEtablissements options={per.visibles} value={per.choix} />}
        <ChoixCaisse caisses={per.caisses} value={per.caisse} />
        {promo && <input type="hidden" name="promo" value={promo.id} />}
      </form>
      <ZoneAjustee>
        <table className="list">
          <thead><tr><th className="num">N°</th><th>Promotion</th><th className="num">Tickets</th><th className="num">Quantité</th><th className="num">CA TTC</th><th className="num">Remise accordée</th><th className="num">Remise / prix</th><th className="num">Remise / ticket</th><th /></tr></thead>
          <tbody>
            {lignes.map((l) => (
              <tr key={l.id} className={promo?.id === l.id ? "sel" : undefined}>
                <td className="num">{l.n}</td>
                <td><b>{l.nom}</b></td>
                <td className="num">{l.tickets}</td>
                <td className="num">{l.qte.toLocaleString("fr-FR")}</td>
                <td className="num">{euros(l.ca)}</td>
                <td className="num">{euros(l.remise)}</td>
                <td className="num">{pct(l.remise, l.ca)}</td>
                <td className="num">{l.tickets > 0 ? euros(Math.round(l.remise / l.tickets)) : ""}</td>
                <td><Link href={q({ promo: l.id })}>Par article</Link></td>
              </tr>
            ))}
            {!lignes.length && <tr><td colSpan={9} className="muted">Aucune vente en promotion sur la période.</td></tr>}
            {lignes.length > 1 && (
              <tr style={{ fontWeight: 700 }}><td /><td>Total</td><td className="num">{tot.tickets}</td><td className="num">{tot.qte.toLocaleString("fr-FR")}</td><td className="num">{euros(tot.ca)}</td><td className="num">{euros(tot.remise)}</td><td className="num">{pct(tot.remise, tot.ca)}</td><td /><td /></tr>
            )}
          </tbody>
        </table>
        {promo && (
          <table className="list" style={{ marginTop: ".6rem" }}>
            <thead><tr><th>Article ({promo.nom})</th><th className="num">Tickets</th><th className="num">Quantité</th><th className="num">CA TTC</th><th className="num">Remise accordée</th><th className="num">Remise / prix</th></tr></thead>
            <tbody>
              {arts.map((a) => (
                <tr key={a.article}><td>{a.article}</td><td className="num">{a.tickets}</td><td className="num">{a.qte.toLocaleString("fr-FR")}</td><td className="num">{euros(a.ca)}</td><td className="num">{euros(a.remise)}</td><td className="num">{pct(a.remise, a.ca)}</td></tr>
              ))}
            </tbody>
          </table>
        )}
      </ZoneAjustee>
    </>
  );
}
