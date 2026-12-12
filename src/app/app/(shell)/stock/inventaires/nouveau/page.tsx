import { requireManager } from "@/lib/auth";
import { articleRows, type ArticleRow } from "@/lib/recherche";
import { dimCritFrom } from "@/lib/dimfiltre";
import Link from "next/link";
import { InvDimensions } from "./InvDimensions";
import { ChoixMulti } from "@/components/ChoixMulti";

type SP = Record<string, string | undefined>;
// Critères de sélection (GYL 11 déc. : « soit par famille, soit par fournisseur, etc. »).
const CRITERES = [
  ["category", "Catégorie"], ["rayon", "Rayon"], ["famille", "Famille"], ["sousFamille", "Sous-famille"], ["fournisseur", "Fournisseur"],
  ["marque", "Marque"], ["saison", "Saison"], ["collection", "Collection"],
] as const;
type Cle = (typeof CRITERES)[number][0];
const liste = (v?: string) => (v ? v.split("|").filter(Boolean) : []);
const aujourdhui = () => new Date().toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" });

export default async function NouvelInventaire({ searchParams }: { searchParams: Promise<SP> }) {
  const { tenant } = await requireManager();
  const sp = await searchParams;
  const total = sp.type === "total";
  const { rows, conf } = await articleRows(tenant.id, tenant.settings, tenant.metier);
  const byId = new Map(rows.map((r) => [r.id, r]));
  // Un article dimensionné reprend la valeur de son générique quand sa fiche ne l'a pas.
  const val = (r: ArticleRow, k: Cle) => (r[k] || (r.parentId ? byId.get(r.parentId)?.[k] ?? "" : "")).trim();
  const suivis = rows.filter((r) => r.stock !== null && r.nbDecl === 0 && (r.active || (r.stock ?? 0) !== 0));
  const options = (k: Cle) => [...new Set(suivis.map((r) => val(r, k)).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr")).map((v) => ({ v }));
  const dc = dimCritFrom(Object.fromEntries(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string")));
  const choix = Object.fromEntries(CRITERES.map(([k]) => [k, liste(sp[k])])) as Record<Cle, string[]>;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date! : aujourdhui();
  return (
    <>
      {sp.err === "vide" && <p className="error">Aucun article choisi.</p>}
      <form method="get" action="/app/stock/inventaires/liste" target="_top" className="inv-fen">
        <section className="inv-bloc">
          <h2>Inventaire</h2>
          <div className="inv-grille inv-trois">
            <div className="field"><label htmlFor="inv-date">Date</label><input id="inv-date" type="date" name="date" defaultValue={date} /></div>
            <div className="field"><label htmlFor="inv-type">Type</label>
              <select id="inv-type" name="type" defaultValue={total ? "total" : "tournant"}><option value="tournant">Tournant</option><option value="total">Total</option></select>
            </div>
            <div className="field"><label htmlFor="inv-label">Libellé</label><input id="inv-label" name="label" defaultValue={sp.label ?? ""} placeholder="Ex. Rayon chaussures" /></div>
          </div>
        </section>
        {!total && (
          <>
            <section className="inv-bloc">
              <h2>Classement</h2>
              <div className="inv-grille">
                {CRITERES.slice(0, 4).map(([k, l]) => (
                  <ChoixMulti key={k} label={l} name={k} value={choix[k]} options={k === "category" ? [...new Set(suivis.map((r) => val(r, "category")).filter(Boolean))].map((v) => ({ v })) : options(k)} />
                ))}
              </div>
            </section>
            <section className="inv-bloc">
              <h2>Origine</h2>
              <div className="inv-grille">
                {CRITERES.slice(4).map(([k, l]) => (
                  <ChoixMulti key={k} label={l} name={k} value={choix[k]} options={options(k)} />
                ))}
              </div>
            </section>
            {conf.dimOpts.actif && (
              <section className="inv-bloc">
                <h2>Dimensions</h2>
                <div className="inv-grille"><InvDimensions opts={conf.dimOpts} initial={dc} /></div>
              </section>
            )}
            <section className="inv-bloc">
              <h2>Article</h2>
              <div className="inv-grille inv-art">
                <div className="field"><label htmlFor="inv-q">Recherche</label><input id="inv-q" name="q" defaultValue={sp.q ?? ""} placeholder="Réf., nom ou code-barres" /></div>
                <label className="chk"><input type="checkbox" name="stock" value="1" defaultChecked={sp.stock === "1"} /><span>Stock non nul</span></label>
              </div>
            </section>
          </>
        )}
        <div className="inv-pied">
          <Link className="btn" href="/app/stock/inventaires">Annuler</Link>
          <button className="btn btn-primary">Créer la liste</button>
        </div>
      </form>
    </>
  );
}
