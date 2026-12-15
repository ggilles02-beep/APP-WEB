import Link from "next/link";
import { pool } from "@/db";
import { db, schema } from "@/db";
import { and, asc, eq } from "drizzle-orm";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { estGagne, estPerdu, etapesCrm, frDate } from "@/lib/crm";
import { ChoixEtablissements } from "@/components/ChoixEtablissements";
import { codesEtab } from "@/lib/stock-etab";
import { etabTravail } from "@/lib/transferts-demande";
import { lirePreference } from "@/app/app/preferences-actions";
import { etablissementsFor } from "@/lib/societe";
import { creerOpportunite, deplacerOpportunite, supprimerOpportunite } from "../actions";

/** Pipeline en colonnes par étape : montant, probabilité, déplacement d'une étape à l'autre. */
export default async function Pipeline({ searchParams }: { searchParams: Promise<{ err?: string; owner?: string; etab?: string }> }) {
  const { tenant, ecrire } = await requireRight("gestion");
  const sp = await searchParams;
  const { err, owner = "" } = sp;
  const etabs = etablissementsFor(tenant.settings).etablissements;
  const miens = etabTravail(tenant.settings, (await lirePreference("etablissement")) as string | null);
  const etab = sp.etab === undefined ? [miens] : codesEtab(sp.etab, tenant.settings);
  const filtre = etab.length > 0 && etab.length < etabs.length ? etab : [];
  const etapes = etapesCrm(tenant.settings);
  const [opps, clients, staff] = await Promise.all([
    pool.query<{ id: string; title: string; etape: string; montant_cents: number; probabilite: number; close_date: string | null; owner: string; etablissement: string; client: string; cid: string }>(
      `select o.id, o.title, o.etape, o.montant_cents, o.probabilite, o.close_date, o.owner, o.etablissement, c.name as client, c.id as cid from crm_opportunites o join tiers c on c.id = o.customer_id
       where o.tenant_id = $1 and ($2 = '' or o.owner = $2) and (cardinality($3::text[]) = 0 or o.etablissement = '' or o.etablissement = any($3::text[])) order by o.updated_at desc`, [tenant.id, owner, filtre]),
    db.query.customers.findMany({ where: and(eq(schema.customers.tenantId, tenant.id), eq(schema.customers.type, "client"), eq(schema.customers.closed, false)), columns: { id: true, name: true }, orderBy: asc(schema.customers.name), limit: 1000 }),
    db.query.users.findMany({ where: and(eq(schema.users.tenantId, tenant.id), eq(schema.users.active, true)), columns: { name: true } }),
  ]);
  const qs = [owner && `owner=${encodeURIComponent(owner)}`, sp.etab !== undefined && `etab=${etab.join(",")}`].filter(Boolean).join("&");
  const ici = `/app/crm/pipeline${qs ? `?${qs}` : ""}`;
  return (
    <>
      <h1>Pipeline</h1>
      {err && <p className="error">{err}</p>}
      {/* Une seule ligne : filtres d'affichage (établissement, commercial) puis création d'une opportunité. */}
      <div className="card row filtres-1l crm-barre" style={{ alignItems: "flex-end", marginBottom: ".5rem", width: "fit-content", maxWidth: "100%" }}>
        <form data-filtres id="pipe-filtres" style={{ display: "contents" }}>
          {etabs.length > 1 && <ChoixEtablissements options={etabs} value={etab} />}
          <div className="field"><label htmlFor="p-o">Commercial</label><select id="p-o" name="owner" defaultValue={owner}><option value="">Tous</option>{staff.map((s) => <option key={s.name}>{s.name}</option>)}</select></div>
        </form>
        {ecrire && (
          <form action={creerOpportunite} style={{ display: "contents" }}>
            <input type="hidden" name="retour" value={ici} />
            <span className="crm-sep" aria-hidden="true" />
            <div className="field"><label htmlFor="n-c">Client ou prospect</label><select id="n-c" name="customerId" required><option value="">—</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
            <div className="field" style={{ flex: 1, minWidth: "10rem" }}><label htmlFor="n-t">Opportunité</label><input id="n-t" name="title" maxLength={120} required /></div>
            {etabs.length > 1 && <div className="field"><label htmlFor="n-e">Rattachée à</label><select id="n-e" name="etablissement" defaultValue={miens}>{etabs.map((e) => <option key={e.code} value={e.code}>{e.code}</option>)}</select></div>}
            <div className="field"><label htmlFor="n-m">Montant (€)</label><input id="n-m" name="montant" inputMode="decimal" style={{ width: "6rem" }} /></div>
            <div className="field"><label htmlFor="n-d">Clôture prévue</label><input id="n-d" type="date" name="closeDate" /></div>
            <button className="btn btn-primary">Créer</button>
          </form>
        )}
      </div>
      <div className="crm-colonnes" style={{ display: "grid", gridTemplateColumns: `repeat(${etapes.length}, minmax(150px, 1fr))`, gap: ".4rem", alignItems: "start" }}>
        {etapes.map((e, k) => {
          const l = opps.rows.filter((o) => o.etape === e);
          return (
            <section key={e} className="card" style={{ padding: ".4rem", background: estGagne(e) ? "#ecfdf3" : estPerdu(e) ? "#fef3f2" : undefined }}>
              <header style={{ display: "flex", justifyContent: "space-between", gap: ".3rem", marginBottom: ".3rem" }}><b>{e}</b><span className="muted">{l.length} · {euros(l.reduce((s, o) => s + o.montant_cents, 0))}</span></header>
              {l.map((o) => (
                <article key={o.id} className="card" style={{ padding: ".35rem", marginBottom: ".3rem", fontSize: ".9rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: ".3rem" }}><b>{o.title}</b>{o.etablissement && <span className="badge" title="Établissement">{o.etablissement}</span>}</div>
                  <div><Link href={`/app/crm/contact?id=${o.cid}`}>{o.client}</Link></div>
                  <div className="muted">{euros(o.montant_cents)} · {o.probabilite} %{o.close_date ? ` · ${frDate(o.close_date)}` : ""}</div>
                  {ecrire && (
                    <div style={{ display: "flex", gap: ".25rem", marginTop: ".25rem" }}>
                      {[k - 1, k + 1].map((n, s) => etapes[n] && (
                        <form key={s} action={deplacerOpportunite}><input type="hidden" name="id" value={o.id} /><input type="hidden" name="etape" value={etapes[n]} /><input type="hidden" name="retour" value={ici} />
                          <button className="btn btn-sm" title={`Vers ${etapes[n]}`} aria-label={`Vers ${etapes[n]}`}>{s === 0 ? "←" : "→"}</button></form>
                      ))}
                      <form action={supprimerOpportunite}><input type="hidden" name="id" value={o.id} /><input type="hidden" name="retour" value={ici} /><button className="btn btn-sm" title="Supprimer">✕</button></form>
                    </div>
                  )}
                </article>
              ))}
            </section>
          );
        })}
      </div>
    </>
  );
}
