import { ChoixMulti } from "@/components/ChoixMulti";
import { InvDimensions } from "@/app/app/(shell)/stock/inventaires/nouveau/InvDimensions";
import type { ArticleRow } from "@/lib/recherche";
import type { DimOpts } from "@/lib/dimcrit";
import { dimCritFrom } from "@/lib/dimfiltre";
import { CRITERES, listeCritere, valeurCritere, type CleCritere } from "@/lib/inventaire-criteres";

/**
 * Choix des articles d'un inventaire : classement, origine, dimensions, recherche, stock non nul.
 * Même composant à la création d'un inventaire et dans ses éditions (GYL 12 déc.).
 */
const TRIS: [string, string][] = [["", "—"], ["category", "Catégorie"], ["famille", "Famille"], ["sku", "Code"], ["name", "Désignation"], ["expected", "Théorique"], ["counted", "Compté"], ["ecart", "Écart"]];

export function CriteresInventaire({ rows, dimOpts, sp, edition = false }: { rows: ArticleRow[]; dimOpts: DimOpts; sp: Record<string, string | undefined>; edition?: boolean }) {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const suivis = rows.filter((r) => r.stock !== null && r.nbDecl === 0 && (r.active || (r.stock ?? 0) !== 0));
  const options = (k: CleCritere) => [...new Set(suivis.map((r) => valeurCritere(byId, r, k)).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr")).map((v) => ({ v }));
  const choix = Object.fromEntries(CRITERES.map(([k]) => [k, listeCritere(sp[k])])) as Record<CleCritere, string[]>;
  const dc = dimCritFrom(Object.fromEntries(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string")));
  return (
    <>
      <section className="inv-bloc">
        <h2>Classement</h2>
        <div className="inv-grille">
          {CRITERES.slice(0, 4).map(([k, l]) => <ChoixMulti key={k} label={l} name={k} value={choix[k]} options={options(k)} />)}
        </div>
      </section>
      <section className="inv-bloc">
        <h2>Origine</h2>
        <div className="inv-grille">
          {CRITERES.slice(4).map(([k, l]) => <ChoixMulti key={k} label={l} name={k} value={choix[k]} options={options(k)} />)}
        </div>
      </section>
      {dimOpts.actif && (
        <section className="inv-bloc">
          <h2>Dimensions</h2>
          <div className="inv-grille"><InvDimensions opts={dimOpts} initial={dc} /></div>
        </section>
      )}
      <section className="inv-bloc">
        <h2>Article</h2>
        <div className="inv-grille inv-art">
          <div className="field"><label htmlFor="inv-q">Recherche</label><input id="inv-q" name="q" defaultValue={sp.q ?? ""} placeholder="Réf., nom ou code-barres" /></div>
          <label className="chk"><input type="checkbox" name="stock" value="1" defaultChecked={sp.stock === "1"} /><span>Stock non nul</span></label>
        </div>
      </section>
      {edition && (
        <section className="inv-bloc inv-span2">
          <h2>Statut des lignes et tri</h2>
          <div className="inv-grille">
            <div className="field"><label htmlFor="ed-statut">Statut de la ligne</label>
              <select id="ed-statut" name="statut" defaultValue={sp.statut ?? ""}>
                <option value="">Toutes</option><option value="compte">Comptées</option><option value="noncompte">Non comptées</option><option value="ecart">Avec écart</option><option value="plus">Écart positif</option><option value="moins">Écart négatif</option>
              </select></div>
            <div className="field"><label htmlFor="ed-actif">Article actif</label>
              <select id="ed-actif" name="actif" defaultValue={sp.actif ?? ""}><option value="">Tous</option><option value="oui">Actifs</option><option value="non">Inactifs</option></select></div>
            {[1, 2, 3].map((n) => (
              <div key={n} className="field"><label htmlFor={`ed-tri${n}`}>Tri {n}</label>
                <div className="row" style={{ gap: ".3rem", flexWrap: "nowrap" }}>
                  <select id={`ed-tri${n}`} name={`tri${n}`} defaultValue={sp[`tri${n}`] ?? ""}>{TRIS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                  <select name={`sens${n}`} aria-label={`Sens du tri ${n}`} defaultValue={sp[`sens${n}`] ?? "asc"} style={{ width: "5rem" }}><option value="asc">↑ croissant</option><option value="desc">↓ décroissant</option></select>
                </div></div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
