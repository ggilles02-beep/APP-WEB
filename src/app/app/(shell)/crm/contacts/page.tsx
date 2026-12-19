import { FUSEAU } from "@/lib/fuseau";
import Link from "next/link";
import { pool } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import { frDate } from "@/lib/crm";
import { ChoixEtablissements } from "@/components/ChoixEtablissements";
import { codesEtab } from "@/lib/stock-etab";
import { etablissementsFor } from "@/lib/societe";
import { etabTravail } from "@/lib/transferts-demande";
import { lirePreference } from "@/app/app/preferences-actions";

type SP = { q?: string; statut?: string; etab?: string };
/** Contacts du CRM : clients et prospects, dernier achat, CA, interactions, prochaine tâche. */
export default async function Contacts({ searchParams }: { searchParams: Promise<SP> }) {
  const { tenant } = await requireRight("gestion");
  const sp = await searchParams;
  const { q = "", statut = "" } = sp;
  const etabs = etablissementsFor(tenant.settings).etablissements;
  // Affichage : établissement de création (par défaut celui de travail) ; la recherche porte sur tous les établissements.
  const etab = sp.etab === undefined ? [etabTravail(tenant.settings, (await lirePreference("etablissement")) as string | null)] : codesEtab(sp.etab, tenant.settings);
  const filtre = etab.length > 0 && etab.length < etabs.length && !q.trim() ? etab : [];
  const r = await pool.query<{ id: string; name: string; status: string; etab: string; phone: string | null; email: string | null; consent: boolean; last: Date | null; ca: number; nb: number; inter: number; tache: string | null }>(
    `select c.id, c.name, c.status, c.phone, c.email, c.marketing_consent as consent, coalesce(c.profile->>'etablissement','') as etab, s.last, coalesce(s.ca,0)::int as ca, coalesce(s.nb,0)::int as nb,
            (select count(*)::int from crm_interactions i where i.customer_id = c.id) as inter,
            (select min(t.due_date) from crm_taches t where t.customer_id = c.id and not t.done) as tache
     from tiers c left join (select customer_id, max(created_at) as last, sum(total_cents) as ca, count(*) as nb from sales where cancels_sale_id is null group by 1) s on s.customer_id = c.id
     where c.tenant_id = $1 and c.type = 'client' and not c.closed and c.anonymized_at is null
       and ($2 = '' or c.status = $2) and ($3 = '' or c.name ilike '%' || $3 || '%' or c.phone ilike '%' || $3 || '%' or c.email ilike '%' || $3 || '%' or c.code ilike '%' || $3 || '%')
       and (cardinality($4::text[]) = 0 or coalesce(c.profile->>'etablissement','') = '' or c.profile->>'etablissement' = any($4::text[]))
     order by c.name limit 500`, [tenant.id, statut, q, filtre]);
  return (
    <>
      <h1>Contacts</h1>
      <form data-filtres className="card row filtres-1l" style={{ alignItems: "center", marginBottom: ".5rem" }}>
        <div className="field"><label htmlFor="c-q">Nom, téléphone ou e-mail</label><input id="c-q" name="q" defaultValue={q} /></div>
        <div className="field"><label htmlFor="c-st">Type</label><select id="c-st" name="statut" defaultValue={statut}><option value="">Clients et prospects</option><option value="client">Clients</option><option value="prospect">Prospects</option></select></div>
        {etabs.length > 1 && <ChoixEtablissements options={etabs} value={etab} />}
      </form>
      <ZoneAjustee>
        <table className="list an-liste">
          <thead><tr><th>Nom</th><th>Type</th><th>Établissement</th><th>Établissement</th><th>Téléphone</th><th>E-mail</th><th className="num">Achats</th><th className="num">CA</th><th>Dernier achat</th><th className="num">Interactions</th><th>Prochaine tâche</th></tr></thead>
          <tbody>
            {r.rows.map((x) => (
              <tr key={x.id}>
                <td><Link href={`/app/crm/contact?id=${x.id}`}>{x.name}</Link></td>
                <td>{x.status === "prospect" ? <span className="badge" style={{ background: "#fef3c7", color: "#92400e" }}>Prospect</span> : <span className="badge">Client</span>}</td>
                <td>{x.etab || "—"}</td>
                <td>{x.etab || "—"}</td>
                <td>{x.phone ?? ""}</td><td>{x.email ?? ""}</td><td className="num">{x.nb}</td><td className="num">{euros(x.ca)}</td>
                <td>{x.last ? x.last.toLocaleDateString("fr-FR", { timeZone: FUSEAU }) : "—"}</td><td className="num">{x.inter}</td><td>{frDate(x.tache)}</td>
              </tr>
            ))}
            {!r.rows.length && <tr><td colSpan={10} className="muted">Aucun contact.</td></tr>}
          </tbody>
          {r.rows.length > 1 && <tfoot><tr><th colSpan={5}>{r.rows.length} contacts</th><th className="num">{r.rows.reduce((s, x) => s + x.nb, 0)}</th><th className="num">{euros(r.rows.reduce((s, x) => s + x.ca, 0))}</th><th colSpan={3} /></tr></tfoot>}
        </table>
      </ZoneAjustee>
    </>
  );
}
