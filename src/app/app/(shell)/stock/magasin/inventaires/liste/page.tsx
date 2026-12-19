import { FUSEAU } from "@/lib/fuseau";
import Link from "next/link";
import { requireAction } from "@/lib/auth";
import { articleRows } from "@/lib/recherche";
import { dimCritFrom, dimInfos, hasDimCrit } from "@/lib/dimfiltre";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import { ExportTableau } from "@/components/ExportTableau";
import { dimensionsFor } from "@/lib/societe";
import { dimsUtiles } from "@/lib/stock-colonnes";
import { lirePreference } from "@/app/app/preferences-actions";
import { perimetreCaisse } from "@/lib/inventaire-caisse";
import { CRITERES, listeCritere, repondAuxCriteres, valeurCritere } from "@/lib/inventaire-criteres";
import { cycleInventaire, dansLeCycle, derniersComptages } from "@/lib/inventaire-tournant";
import { CocherTout } from "../../../inventaires/nouveau/CocherTout";
import { creerInventaireCaisseSelection } from "../../inventaire-actions";

type SP = Record<string, string | undefined>;
const aujourdhui = () => new Date().toLocaleDateString("fr-CA", { timeZone: FUSEAU });

/** Liste des articles d'un nouvel inventaire en caisse : mêmes critères que le back office, limitée au dépôt de la caisse, sans prix. */
export default async function ListeInventaireCaisse({ searchParams }: { searchParams: Promise<SP> }) {
  const { tenant } = await requireAction("inventaireCaisse");
  const sp = await searchParams;
  const total = sp.type === "total";
  const per = await lirePreference("etablissement").then((p) => perimetreCaisse(tenant.settings, p as string | null));
  const { rows, conf } = await articleRows(tenant.id, tenant.settings, tenant.metier);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const suivis = rows.filter((r) => r.stock !== null && r.nbDecl === 0 && (r.active || (r.stock ?? 0) !== 0));
  const dc = dimCritFrom(Object.fromEntries(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string")));
  const di = !total && hasDimCrit(dc) ? await dimInfos(tenant.id) : null;
  const cycle = cycleInventaire(tenant.settings);
  const jour = aujourdhui();
  const dernier = await derniersComptages(tenant.id, per.etab, per.depot);
  const exclure = !total && sp.exclure === "1";
  const retenus = suivis.filter((r) => total || (repondAuxCriteres(byId, r, sp, dc, di) && !(exclure && dansLeCycle(dernier.get(r.id), cycle, jour))));
  const dejaFaits = !total && exclure ? suivis.filter((r) => repondAuxCriteres(byId, r, sp, dc, di) && dansLeCycle(dernier.get(r.id), cycle, jour)).length : 0;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date! : jour;
  const dm = dimensionsFor(tenant.settings, tenant.metier);
  const colsDim = dm.actif ? [...dimsUtiles(tenant.settings, tenant.metier)].sort().filter((d) => d <= dm.nb) : [];
  const catNom = new Map(conf.categories.map((c) => [c.id, c.name]));
  const retour = new URLSearchParams(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string")).toString();
  const criteres = CRITERES.filter(([k]) => listeCritere(sp[k]).length).map(([k, l]) => `${l.toLowerCase()} ${listeCritere(sp[k]).join(", ")}`).join(" — ");
  const fr = (d: string) => d.split("-").reverse().join("/");
  return (
    <>
      <div className="row" style={{ margin: ".2rem 0" }}>
        <h1 style={{ margin: 0 }}>Nouvel inventaire : liste des articles</h1>
        <span className="spacer" />
        <Link className="btn btn-sm" href={`/app/stock/magasin/inventaires/nouveau?${retour}`}>← Modifier les critères</Link>
      </div>
      <form action={creerInventaireCaisseSelection}>
        <input type="hidden" name="type" value={total ? "total" : "tournant"} />
        <input type="hidden" name="date" value={date} />
        <input type="hidden" name="label" value={sp.label ?? ""} />
        <input type="hidden" name="criteres" value={total ? "total" : criteres} />
        <div className="row inv-sel-barre">
          <b>{retenus.length} article(s)</b>
          {dejaFaits > 0 && <span className="muted">{dejaFaits} déjà compté(s) depuis moins de {cycle} jours, non repris</span>}
          {!total && retenus.length > 0 && <CocherTout />}
          <span className="spacer" />
          <button className="btn btn-primary btn-sm" disabled={!retenus.length}>Créer l&apos;inventaire</button>
        </div>
        <ZoneAjustee>
          <ExportTableau cible="tbl-inventaire-caisse-liste" titre="Inventaire" />
          <table className="list inv-sel" id="tbl-inventaire-caisse-liste">
            <thead><tr>{!total && <th />}<th>Réf.</th><th>Article</th>{colsDim.map((d) => <th key={d}>{dm.noms[d - 1]}</th>)}<th>Catégorie</th><th>Famille</th><th>Dernier comptage</th></tr></thead>
            <tbody>
              {retenus.map((r) => (
                <tr key={r.id}>
                  {!total && <td><input type="checkbox" name="ids" value={r.id} defaultChecked aria-label={`Inclure ${r.name}`} /></td>}
                  <td>{r.sku}</td><td>{r.designation}</td>{colsDim.map((d) => <td key={d}>{r.dimVals[d] ?? ""}</td>)}
                  <td>{catNom.get(r.categoryId) ?? valeurCritere(byId, r, "category")}</td><td>{valeurCritere(byId, r, "famille")}</td>
                  <td>{dernier.get(r.id) ? fr(dernier.get(r.id)!) : "—"}</td>
                </tr>
              ))}
              {!retenus.length && <tr><td colSpan={6 + colsDim.length} className="muted">Aucun article ne correspond.</td></tr>}
            </tbody>
          </table>
        </ZoneAjustee>
      </form>
    </>
  );
}
