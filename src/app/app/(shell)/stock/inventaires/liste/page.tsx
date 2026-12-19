import { FUSEAU } from "@/lib/fuseau";
import { ExportTableau } from "@/components/ExportTableau";
import Link from "next/link";
import { requireManager } from "@/lib/auth";
import { articleRows, type ArticleRow } from "@/lib/recherche";
import { dimCritFrom, dimInfos, hasDimCrit, matchDims } from "@/lib/dimfiltre";
import { DimSelects } from "@/components/DimSelects";
import { ChoixMulti } from "@/components/ChoixMulti";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import { dimensionsFor } from "@/lib/societe";
import { dimsUtiles } from "@/lib/stock-colonnes";
import { CocherTout } from "../nouveau/CocherTout";
import { creerInventaireSelection } from "../../achats-actions";

type SP = Record<string, string | undefined>;
// Critères de sélection (GYL 11 déc. : « soit par famille, soit par fournisseur, etc. »).
const CRITERES = [
  ["category", "Catégorie"], ["rayon", "Rayon"], ["famille", "Famille"], ["sousFamille", "Sous-famille"], ["fournisseur", "Fournisseur"],
  ["marque", "Marque"], ["saison", "Saison"], ["collection", "Collection"],
] as const;
type Cle = (typeof CRITERES)[number][0];
const liste = (v?: string) => (v ? v.split("|").filter(Boolean) : []);
const aujourdhui = () => new Date().toLocaleDateString("fr-CA", { timeZone: FUSEAU });

export default async function ListeInventaire({ searchParams }: { searchParams: Promise<SP> }) {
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
  const lancee = true;
  const retenus = !lancee ? [] : suivis.filter((r) => total || (
    CRITERES.every(([k]) => !choix[k].length || choix[k].includes(val(r, k)))
    && (!q || `${r.sku} ${r.name} ${r.codes.join(" ")}`.toLowerCase().includes(q))
    && (sp.stock !== "1" || (r.stock ?? 0) !== 0)
    && (!di || matchDims(di.get(r.id), dc))
  ));
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date! : aujourdhui();
  const dm = dimensionsFor(tenant.settings, tenant.metier);
  const colsDim = dm.actif ? [...dimsUtiles(tenant.settings, tenant.metier)].sort().filter((d) => d <= dm.nb) : [];
  const catNom = new Map(conf.categories.map((c) => [c.id, c.name]));
  return (
    <>
      <div className="row" style={{ margin: ".2rem 0" }}>
        <h1 style={{ margin: 0 }}>Nouvel inventaire : liste des articles</h1>
        <span className="spacer" />
        <Link className="btn btn-sm" href="/app/stock/inventaires/nouveau">← Modifier les critères</Link>
      </div>
      {sp.err === "vide" && <p className="error">Aucun article choisi.</p>}
      {lancee && (
        <form action={creerInventaireSelection}>
          <input type="hidden" name="type" value={total ? "total" : "tournant"} />
          <input type="hidden" name="date" value={date} />
          <input type="hidden" name="etab" value={sp.etab ?? ""} />
          <input type="hidden" name="depot" value={([] as string[]).concat(sp.depot ?? []).join(",")} />
          <input type="hidden" name="label" value={sp.label ?? ""} />
          <input type="hidden" name="criteres" value={total ? "total" : CRITERES.filter(([k]) => choix[k].length).map(([k, l]) => `${l.toLowerCase()} ${choix[k].join(", ")}`).join(" — ")} />
          <div className="row inv-sel-barre">
            <b>{retenus.length} article(s)</b>
            {!total && retenus.length > 0 && <CocherTout />}
            <span className="spacer" />
            
            <button className="btn btn-primary btn-sm" disabled={!retenus.length}>Créer l&apos;inventaire</button>
          </div>
          <ZoneAjustee>
            <ExportTableau cible="tbl-inventaire-liste" titre="Inventaire" />
        <table className="list inv-sel" id="tbl-inventaire-liste">
              <thead><tr>{!total && <th />}<th>Réf.</th><th>Article</th>{colsDim.map((d) => <th key={d}>{dm.noms[d - 1]}</th>)}<th>Catégorie</th><th>Famille</th><th>Fournisseur</th><th className="num">Stock</th></tr></thead>
              <tbody>
                {retenus.map((r) => (
                  <tr key={r.id}>
                    {!total && <td><input type="checkbox" name="ids" value={r.id} defaultChecked aria-label={`Inclure ${r.name}`} /></td>}
                    <td>{r.sku}</td><td>{r.designation}</td>{colsDim.map((d) => <td key={d}>{r.dimVals[d] ?? ""}</td>)}<td>{catNom.get(r.categoryId) ?? val(r, "category")}</td><td>{val(r, "famille")}</td><td>{val(r, "fournisseur")}</td>
                    <td className="num">{(r.stock ?? 0).toLocaleString("fr-FR")}</td>
                  </tr>
                ))}
                {!retenus.length && <tr><td colSpan={7 + colsDim.length} className="muted">Aucun article ne correspond.</td></tr>}
              </tbody>
            </table>
          </ZoneAjustee>
        </form>
      )}
    </>
  );
}
