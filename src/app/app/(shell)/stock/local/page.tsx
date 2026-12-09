import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { etablissementsFor } from "@/lib/societe";
import { stockLocal } from "@/lib/transferts";
import { ecrirePreference, lirePreference } from "@/app/app/preferences-actions";

/** Stock local : on choisit l'établissement, on voit le disponible de ses dépôts (et le total), par article et dimension. */
export default async function StockLocal({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant, d } = await requireRight("gestion");
  const sp = await searchParams;
  const { etablissements } = etablissementsFor(tenant.settings);
  const ouverts = etablissements.filter((e) => !e.closed);
  const pref = (await lirePreference("etablissement")) as string | null;
  const mien = ouverts.find((e) => e.code === pref)?.code ?? ouverts[0]?.code ?? "E01";
  const autres = d.action("stockAutres");
  // Sans le droit « voir le stock des autres établissements », seulement son établissement ; avec, ceux dont le stock est visible.
  const choix = autres ? ouverts.filter((e) => e.code === mien || d.gerant || e.profile?.stockVisible !== "non") : ouverts.filter((e) => e.code === mien);
  const etab = choix.find((e) => e.code === sp.etab)?.code ?? mien;
  if (sp.mien === "1" && sp.etab && etab === sp.etab && etab !== pref) await ecrirePreference("etablissement", etab);
  const familles = await db.query.categories.findMany({ where: eq(schema.categories.tenantId, tenant.id), orderBy: asc(schema.categories.name) });
  const { depots, rows } = await stockLocal(tenant.id, tenant.settings, etab, { q: sp.q, dispo: sp.dispo, famille: sp.famille });
  const e = etablissements.find((x) => x.code === etab);
  const qs = new URLSearchParams(Object.entries({ etab, q: sp.q, dispo: sp.dispo, famille: sp.famille }).filter(([, v]) => v) as [string, string][]).toString();
  const totalQ = rows.reduce((a, r) => a + Math.max(0, r.total), 0);
  return (
    <>
      <div className="row">
        <h1>Stock local · {e?.name}</h1>
        <span className="spacer" />
        <a className="btn" href={`/app/stock-local-export?${qs}`}>⬇ Export CSV</a>
        {autres && <Link className="btn" href="/app/stock/etablissements">Tous les établissements</Link>}
      </div>
      <p className="muted" style={{ marginTop: "-.5rem" }}>Disponible des dépôts rattachés à l&apos;établissement (fiche établissement › Informations › Dépôts). Ton établissement de travail : <b>{etablissements.find((x) => x.code === mien)?.name}</b>.</p>
      <form className="card ach-filtres" style={{ display: "flex", gap: ".6rem", flexWrap: "wrap", alignItems: "flex-end", marginBottom: "1rem" }}>
        <div className="field" style={{ margin: 0 }}><label htmlFor="etab">Établissement</label><select id="etab" name="etab" defaultValue={etab} disabled={choix.length < 2}>{choix.map((x) => <option key={x.code} value={x.code}>{x.code} · {x.name}{x.profile?.type === "Dépôt central" ? " (dépôt central)" : ""}</option>)}</select></div>
        <div className="field" style={{ margin: 0 }}><label htmlFor="famille">Famille</label><select id="famille" name="famille" defaultValue={sp.famille ?? ""}><option value="">Toutes</option>{familles.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        <div className="field" style={{ margin: 0 }}><label htmlFor="dispo">Disponible</label><select id="dispo" name="dispo" defaultValue={sp.dispo ?? ""}><option value="">Tous les articles</option><option value="positif">En stock</option><option value="rupture">En rupture</option><option value="negatif">Stock négatif</option></select></div>
        <div className="field" style={{ margin: 0, minWidth: 200 }}><label htmlFor="q">Article</label><input id="q" name="q" defaultValue={sp.q} placeholder="Code, nom, dimension…" /></div>
        {choix.length > 1 && <label className="chk" style={{ margin: 0 }}><input type="checkbox" name="mien" value="1" /><span>En faire mon établissement</span></label>}
        <button className="btn btn-primary">Afficher</button>
      </form>
      <div className="stats">
        <div className="card stat"><div className="muted">Articles</div><div className="value">{rows.length}</div></div>
        <div className="card stat"><div className="muted">Quantité en stock</div><div className="value">{totalQ.toLocaleString("fr-FR")}</div></div>
        <div className="card stat"><div className="muted">Valeur (prix d&apos;achat)</div><div className="value">{euros(rows.reduce((a, r) => a + r.valeurCents, 0))}</div></div>
      </div>
      {!depots.length ? <p className="muted">Aucun dépôt n&apos;est rattaché à cet établissement : ajoute-en dans sa fiche (Data › Établissements).</p> : (
        <div className="grille-scroll">
          <table className="list grille-saisie">
            <thead><tr><th>Code</th><th>Article</th><th>Dimension</th><th>Famille</th>{depots.map((x) => <th key={x.code} className="num">{x.name}</th>)}<th className="num">Total</th><th className="num">Valeur PA</th></tr></thead>
            <tbody>
              {rows.slice(0, 2000).map((r) => (
                <tr key={r.id}>
                  <td>{r.code}</td><td><Link href={`/app/stock/article?id=${r.id}`}>{r.article}</Link></td><td>{r.dimension}</td><td>{r.famille}</td>
                  {r.parDepot.map((q, i) => <td key={i} className="num" style={{ color: q < 0 ? "#dc2626" : q === 0 ? "#9ca3af" : undefined }}>{q.toLocaleString("fr-FR")}</td>)}
                  <td className="num"><b>{r.total.toLocaleString("fr-FR")}</b></td><td className="num">{euros(r.valeurCents)}</td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={depots.length + 6} className="muted">Aucun article.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
