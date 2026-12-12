import { requireManager } from "@/lib/auth";
import { articleRows, type ArticleRow } from "@/lib/recherche";
import { dimCritFrom } from "@/lib/dimfiltre";
import { DimSelects } from "@/components/DimSelects";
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
      <h1>Nouvel inventaire</h1>
      {sp.err === "vide" && <p className="error">Aucun article choisi.</p>}
      <form method="get" action="/app/stock/inventaires/liste" target="_top" className="card row filtres inv-criteres">
        <div className="field"><label htmlFor="inv-date">Date</label><input id="inv-date" type="date" name="date" defaultValue={date} /></div>
        <div className="field"><label htmlFor="inv-type">Inventaire</label>
          <select id="inv-type" name="type" defaultValue={total ? "total" : "tournant"}><option value="tournant">Tournant</option><option value="total">Total</option></select>
        </div>
        <div className="field"><label htmlFor="inv-label">Libellé</label><input id="inv-label" name="label" defaultValue={sp.label ?? ""} placeholder="Ex. Rayon chaussures" /></div>
        {!total && (
          <>
            {CRITERES.map(([k, l]) => (
              <ChoixMulti key={k} label={l} name={k} value={choix[k]} options={k === "category" ? [...new Set(suivis.map((r) => val(r, "category")).filter(Boolean))].map((v) => ({ v })) : options(k)} />
            ))}
            <DimSelects opts={conf.dimOpts} values={dc} idPrefix="inv" />
            <div className="field"><label htmlFor="inv-q">Article</label><input id="inv-q" name="q" defaultValue={sp.q ?? ""} placeholder="Réf., nom ou code-barres" /></div>
            <label className="chk"><input type="checkbox" name="stock" value="1" defaultChecked={sp.stock === "1"} /><span>Stock non nul</span></label>
          </>
        )}
        <button className="btn btn-primary">Créer la liste</button>
      </form>
    </>
  );
}
