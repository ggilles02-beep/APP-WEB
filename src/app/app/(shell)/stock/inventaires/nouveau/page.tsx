import Link from "next/link";
import { requireManager } from "@/lib/auth";
import { articleRows, type ArticleRow } from "@/lib/recherche";
import { dimCritFrom, dimInfos, hasDimCrit, matchDims } from "@/lib/dimfiltre";
import { DimSelects } from "@/components/DimSelects";
import { ChoixMulti } from "@/components/ChoixMulti";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import { CocherTout } from "./CocherTout";
import { creerInventaireSelection } from "../../achats-actions";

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
  const choix = Object.fromEntries(CRITERES.map(([k]) => [k, liste(sp[k])])) as Record<Cle, string[]>;
  const q = (sp.q ?? "").trim().toLowerCase();
  const dc = dimCritFrom(Object.fromEntries(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string")));
  const di = !total && hasDimCrit(dc) ? await dimInfos(tenant.id) : null;
  const lancee = sp.voir === "1";
  const retenus = !lancee ? [] : suivis.filter((r) => total || (
    CRITERES.every(([k]) => !choix[k].length || choix[k].includes(val(r, k)))
    && (!q || `${r.sku} ${r.name} ${r.codes.join(" ")}`.toLowerCase().includes(q))
    && (sp.stock !== "1" || (r.stock ?? 0) !== 0)
    && (!di || matchDims(di.get(r.id), dc))
  ));
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date! : aujourdhui();
  const catNom = new Map(conf.categories.map((c) => [c.id, c.name]));
  return (
    <>
      <h1>Nouvel inventaire</h1>
      {sp.err === "vide" && <p className="error">Aucun article choisi.</p>}
      <form method="get" className="card row filtres inv-criteres">
        <input type="hidden" name="voir" value="1" />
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
        <button className="btn btn-primary">Afficher les articles</button>
      </form>
      {lancee && (
        <form action={creerInventaireSelection}>
          <input type="hidden" name="type" value={total ? "total" : "tournant"} />
          <input type="hidden" name="date" value={date} />
          <input type="hidden" name="label" value={sp.label ?? ""} />
          <input type="hidden" name="criteres" value={total ? "total" : CRITERES.filter(([k]) => choix[k].length).map(([k, l]) => `${l.toLowerCase()} ${choix[k].join(", ")}`).join(" — ")} />
          <div className="row inv-sel-barre">
            <b>{retenus.length} article(s)</b>
            {!total && retenus.length > 0 && <CocherTout />}
            <span className="spacer" />
            <Link className="btn btn-sm" href="?">Effacer</Link>
            <button className="btn btn-primary btn-sm" disabled={!retenus.length}>Créer l&apos;inventaire</button>
          </div>
          <ZoneAjustee>
            <table className="list inv-sel">
              <thead><tr>{!total && <th />}<th>Réf.</th><th>Article</th><th>Catégorie</th><th>Famille</th><th>Fournisseur</th><th className="num">Stock</th></tr></thead>
              <tbody>
                {retenus.map((r) => (
                  <tr key={r.id}>
                    {!total && <td><input type="checkbox" name="ids" value={r.id} defaultChecked aria-label={`Inclure ${r.name}`} /></td>}
                    <td>{r.sku}</td><td>{r.name}</td><td>{catNom.get(r.categoryId) ?? val(r, "category")}</td><td>{val(r, "famille")}</td><td>{val(r, "fournisseur")}</td>
                    <td className="num">{(r.stock ?? 0).toLocaleString("fr-FR")}</td>
                  </tr>
                ))}
                {!retenus.length && <tr><td colSpan={7} className="muted">Aucun article ne correspond.</td></tr>}
              </tbody>
            </table>
          </ZoneAjustee>
        </form>
      )}
    </>
  );
}
