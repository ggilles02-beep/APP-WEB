import Link from "next/link";
import { pool } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { aujourdhui, delaiInactif, delaiProspect, estGagne, estPerdu, etapesCrm, frDate } from "@/lib/crm";
import { relancesACreer } from "./actions";

/** Tableau de bord du CRM : clients actifs et inactifs, nouveaux, prospects, pipeline, conversion, tâches. */
export default async function CrmAccueil() {
  const { tenant } = await requireRight("gestion");
  const T = tenant.id, inactif = delaiInactif(tenant.settings), etapes = etapesCrm(tenant.settings);
  const j = aujourdhui();
  const [cli, opp, taches, relances, prochaines] = await Promise.all([
    pool.query<{ actifs: number; inactifs: number; sans: number; nouveaux: number; prospects: number; consent: number }>(
      `select count(*) filter (where c.status='client' and l.last >= now() - ($2 || ' days')::interval)::int as actifs,
              count(*) filter (where c.status='client' and l.last < now() - ($2 || ' days')::interval)::int as inactifs,
              count(*) filter (where c.status='client' and l.last is null)::int as sans,
              count(*) filter (where c.created_at >= now() - interval '30 days')::int as nouveaux,
              count(*) filter (where c.status='prospect')::int as prospects,
              count(*) filter (where c.marketing_consent)::int as consent
       from tiers c left join (select customer_id, max(created_at) as last from sales where cancels_sale_id is null group by 1) l on l.customer_id = c.id
       where c.tenant_id = $1 and c.type='client' and not c.closed and c.anonymized_at is null`, [T, String(inactif)]),
    pool.query<{ etape: string; n: number; montant: number; pondere: number; r30: number }>(
      `select etape, count(*)::int as n, coalesce(sum(montant_cents),0)::int as montant, coalesce(sum(montant_cents * probabilite / 100),0)::int as pondere,
              count(*) filter (where updated_at >= now() - interval '30 days')::int as r30 from crm_opportunites where tenant_id = $1 group by etape`, [T]),
    pool.query<{ retard: number; aujourdhui: number; avenir: number }>(
      `select count(*) filter (where due_date < $2)::int as retard, count(*) filter (where due_date = $2)::int as aujourdhui, count(*) filter (where due_date > $2)::int as avenir
       from crm_taches where tenant_id = $1 and not done`, [T, j]),
    relancesACreer(T, inactif, delaiProspect(tenant.settings)),
    pool.query<{ id: string; title: string; due_date: string; name: string | null }>(
      `select t.id, t.title, t.due_date, c.name from crm_taches t left join tiers c on c.id = t.customer_id where t.tenant_id = $1 and not t.done order by t.due_date asc limit 6`, [T]),
  ]);
  const c = cli.rows[0], t = taches.rows[0];
  const ouvertes = opp.rows.filter((r) => !estGagne(r.etape) && !estPerdu(r.etape));
  const gagnees = opp.rows.filter((r) => estGagne(r.etape)), perdues = opp.rows.filter((r) => estPerdu(r.etape));
  const nG = gagnees.reduce((s, r) => s + r.n, 0), nP = perdues.reduce((s, r) => s + r.n, 0);
  const stat = (label: string, valeur: string, href?: string, rouge = false) => (
    <div className="card stat">{href ? <Link href={href}><div className="muted">{label}</div><div className="value" style={rouge ? { color: "#dc2626" } : undefined}>{valeur}</div></Link> : <><div className="muted">{label}</div><div className="value">{valeur}</div></>}</div>
  );
  return (
    <>
      <h1>CRM</h1>
      <div className="stats">
        {stat("Clients actifs", String(c.actifs), "/app/crm/contacts")}
        {stat(`Inactifs (> ${inactif} j)`, String(c.inactifs), "/app/crm/relances")}
        {stat("Nouveaux (30 j)", String(c.nouveaux), "/app/crm/contacts")}
        {stat("Prospects", String(c.prospects), "/app/crm/contacts?statut=prospect")}
        {stat("Consentement marketing", String(c.consent))}
      </div>
      <div className="stats">
        {stat("Opportunités ouvertes", String(ouvertes.reduce((s, r) => s + r.n, 0)), "/app/crm/pipeline")}
        {stat("Montant du pipeline", euros(ouvertes.reduce((s, r) => s + r.montant, 0)), "/app/crm/pipeline")}
        {stat("Prévision pondérée", euros(ouvertes.reduce((s, r) => s + r.pondere, 0)), "/app/crm/pipeline")}
        {stat("Gagné (30 j)", euros(gagnees.reduce((s, r) => s + r.montant, 0)))}
        {stat("Taux de conversion", nG + nP ? `${Math.round((nG * 100) / (nG + nP))} %` : "—")}
      </div>
      <div className="stats">
        {stat("Tâches en retard", String(t.retard), "/app/crm/taches?vue=retard", t.retard > 0)}
        {stat("Tâches du jour", String(t.aujourdhui), "/app/crm/taches?vue=jour")}
        {stat("Tâches à venir", String(t.avenir), "/app/crm/taches?vue=avenir")}
        {stat("Relances à créer", String(relances.length), "/app/crm/relances")}
      </div>
      <div className="row" style={{ alignItems: "flex-start", gap: ".8rem" }}>
        <div style={{ flex: 1 }}>
          <h2>Pipeline par étape</h2>
          <table className="list an-liste">
            <thead><tr><th>Étape</th><th className="num">Opportunités</th><th className="num">Montant</th><th className="num">Pondéré</th></tr></thead>
            <tbody>{etapes.map((e) => { const r = opp.rows.find((x) => x.etape === e); return <tr key={e}><td>{e}</td><td className="num">{r?.n ?? 0}</td><td className="num">{euros(r?.montant ?? 0)}</td><td className="num">{estGagne(e) || estPerdu(e) ? "—" : euros(r?.pondere ?? 0)}</td></tr>; })}</tbody>
          </table>
        </div>
        <div style={{ flex: 1 }}>
          <h2>Prochaines tâches</h2>
          <table className="list an-liste">
            <thead><tr><th>Échéance</th><th>Tâche</th><th>Contact</th></tr></thead>
            <tbody>{prochaines.rows.map((r) => <tr key={r.id}><td style={r.due_date < j ? { color: "#dc2626" } : undefined}>{frDate(r.due_date)}</td><td>{r.title}</td><td>{r.name ?? "—"}</td></tr>)}
              {!prochaines.rows.length && <tr><td colSpan={3} className="muted">Aucune tâche ouverte.</td></tr>}</tbody>
          </table>
        </div>
      </div>
    </>
  );
}
