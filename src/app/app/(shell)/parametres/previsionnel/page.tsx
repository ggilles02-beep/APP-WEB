import Link from "next/link";
import { requireManager } from "@/lib/auth";
import { GrilleMois, type LigneGrille } from "@/components/GrilleMois";
import { PrevOnglets } from "@/components/PrevOnglets";
import {
  INDICATEURS, INDIC_AXE, scenariosDe, libScenario, baseHistorique, configPrev, estNiveau, estScenario, etabsDe, lireBudgets, obj, realise, saisonnalite, serieReel, sousReel, zero, libIndic,
} from "@/lib/previsionnel";
import { copierEtablissement, deriverScenarios, effacerObjectifs, enregistrerObjectifs, genererObjectifs } from "./actions";

type SP = { annee?: string; scenario?: string; etab?: string; axe?: string; ok?: string };

/** Paramètres › Prévisionnel › Objectifs : grille mensuelle par scénario, établissement et axe (global, famille, vendeur). */
export default async function ObjectifsPrev({ searchParams }: { searchParams: Promise<SP> }) {
  const { tenant } = await requireManager();
  const sp = await searchParams;
  const annee = Number(sp.annee) || new Date().getFullYear();
  const scenario = estScenario(sp.scenario, tenant.settings) ? sp.scenario! : "realiste";
  const { list } = etabsDe(tenant.settings);
  const etab = list.some((e) => e.code === sp.etab) ? sp.etab! : list[0]?.code ?? "E01";
  const axe = sp.axe === "famille" || sp.axe === "vendeur" ? sp.axe : "global";
  const cfg = configPrev(tenant.settings);
  const [{ b, derive }, n1, n] = await Promise.all([lireBudgets(tenant.id, annee, scenario, etab, cfg, tenant.settings), realise(tenant, annee - 1), realise(tenant, annee)]);
  const qs = (o: Partial<SP>) => new URLSearchParams({ annee: String(annee), scenario, etab, axe, ...o } as Record<string, string>).toString();
  const histoCa = baseHistorique(serieReel(n1, "ca_ht", etab), serieReel(n, "ca_ht", etab), "ca_ht", annee);
  const poids = saisonnalite(histoCa, annee);
  let lignes: LigneGrille[] = [];
  if (axe === "global") {
    lignes = INDICATEURS.map((i) => ({
      key: i.key, label: i.label, aide: i.aide, unite: i.unite as "eur" | "nb", niveau: estNiveau(i.key),
      valeurs: obj(b, i.key), historique: baseHistorique(serieReel(n1, i.key, etab), serieReel(n, i.key, etab), i.key, annee),
    }));
  } else {
    const h1 = sousReel(n1, axe, etab), h = sousReel(n, axe, etab);
    const cles = new Set<string>([...h1.keys(), ...h.keys()]);
    for (const k of b.keys()) if (k.startsWith(`${axe}|`)) cles.add(k.split("|")[1]);
    for (const c of [...cles].sort((x, y) => x.localeCompare(y, "fr"))) {
      for (const i of INDIC_AXE[axe]) {
        lignes.push({
          key: `${c}::${i}`, label: `${c} · ${libIndic(i)}`, unite: i === "tickets" ? "nb" : "eur",
          valeurs: obj(b, i, axe, c), historique: baseHistorique(h1.get(c)?.[i] ?? zero(), h.get(c)?.[i] ?? zero(), i, annee),
        });
      }
    }
  }
  return (
    <>
      <h1>Prévisionnel : objectifs {annee}</h1>
      <div className="onglets-bloc">
      <PrevOnglets zone="parametres" actif="objectifs" />
      {sp.ok && <p className="ok">✅ {sp.ok === "1" ? "Objectifs enregistrés." : sp.ok}</p>}
      <form data-filtres className="row card" style={{ gap: ".8rem", alignItems: "flex-end", flexWrap: "wrap", marginBottom: ".8rem" }}>
        <div className="field" style={{ margin: 0 }}><label htmlFor="pv-annee">Année</label><select id="pv-annee" name="annee" defaultValue={annee}>{[annee - 1, annee, annee + 1, annee + 2].map((a) => <option key={a}>{a}</option>)}</select></div>
        <div className="field" style={{ margin: 0 }}><label htmlFor="pv-sc">Scénario</label><select id="pv-sc" name="scenario" defaultValue={scenario}>{scenariosDe(tenant.settings).map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select></div>
        <div className="field" style={{ margin: 0 }}><label htmlFor="pv-etab">Établissement</label><select id="pv-etab" name="etab" defaultValue={etab}>{list.map((e) => <option key={e.code} value={e.code}>{e.code} · {e.name}</option>)}</select></div>
        <input type="hidden" name="axe" value={axe} />
      </form>
      <div className="tabs" style={{ marginBottom: ".6rem" }}>
        {[["global", "Indicateurs généraux"], ["famille", "Par famille d'articles"], ["vendeur", "Par vendeur"]].map(([k, l]) => <Link key={k} className={`tab${axe === k ? " on" : ""}`} href={`/app/parametres/previsionnel?${qs({ axe: k })}`}>{l}</Link>)}
      </div>
      {derive && <p className="muted">Ce scénario n&apos;a pas d&apos;objectifs propres : la grille montre « {libScenario(tenant.settings, "realiste")} » corrigé des hypothèses du scénario (<Link href="/app/parametres/previsionnel/reglages#scenarios">scénarios</Link>). Enregistre pour le figer.</p>}
      <p className="muted" style={{ fontSize: ".85rem" }}>Montants HT en euros. En gris : l&apos;historique (année précédente, complétée des derniers mois connus). « Répartir » ventile un total annuel selon la saisonnalité de l&apos;historique{poids.every((p) => Math.abs(p - poids[0]) < 0.01) ? " (linéaire, l'historique est trop court)" : ""}. La consolidation additionne les établissements dans Statistics.</p>
      <form action={enregistrerObjectifs}>
        <input type="hidden" name="annee" value={annee} /><input type="hidden" name="scenario" value={scenario} /><input type="hidden" name="etab" value={etab} /><input type="hidden" name="axe" value={axe} />
        {lignes.length ? <GrilleMois lignes={lignes} poids={poids} /> : <p className="card muted">Aucune {axe === "famille" ? "famille" : "vente par vendeur"} dans l&apos;historique : génère d&apos;abord des ventes, ou renseigne les familles des articles.</p>}
        <div className="soc-actions" style={{ marginTop: ".8rem" }}><button className="btn btn-primary">Enregistrer les objectifs</button></div>
      </form>
      <div className="grid2" style={{ marginTop: "1.2rem", gap: "1rem" }}>
        <form action={genererObjectifs} className="card">
          <h3 style={{ marginTop: 0 }}>Générer depuis l&apos;historique</h3>
          <p className="muted">Reprend le réalisé de {annee - 1} (complété des derniers mois connus) avec une évolution, en gardant la saisonnalité.</p>
          <input type="hidden" name="annee" value={annee} /><input type="hidden" name="scenario" value={scenario} /><input type="hidden" name="axe" value={axe} />
          <div className="row" style={{ gap: ".6rem", alignItems: "flex-end" }}>
            <div className="field" style={{ margin: 0 }}><label htmlFor="g-pct">Évolution %</label><input id="g-pct" name="pct" defaultValue="5" inputMode="decimal" style={{ width: 80 }} /></div>
            <div className="field" style={{ margin: 0 }}><label htmlFor="g-etab">Pour</label><select id="g-etab" name="etab" defaultValue={etab}><option value="*">Tous les établissements</option>{list.map((e) => <option key={e.code} value={e.code}>{e.code} · {e.name}</option>)}</select></div>
            <button className="btn btn-primary">Générer</button>
          </div>
        </form>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Scénarios et copies</h3>
          <form action={deriverScenarios} className="row" style={{ gap: ".5rem", alignItems: "center" }}>
            <input type="hidden" name="annee" value={annee} /><input type="hidden" name="etab" value={etab} /><input type="hidden" name="axe" value={axe} />
            <button className="btn">Calculer prudent et optimiste</button><span className="muted">réaliste {cfg.coefPrudent} % / +{cfg.coefOptimiste} % (<Link href="/app/parametres/previsionnel/reglages">réglages</Link>)</span>
          </form>
          {list.length > 1 && (
            <form action={copierEtablissement} className="row" style={{ gap: ".5rem", alignItems: "center", marginTop: ".6rem" }}>
              <input type="hidden" name="annee" value={annee} /><input type="hidden" name="scenario" value={scenario} /><input type="hidden" name="etab" value={etab} /><input type="hidden" name="axe" value={axe} />
              <span>Copier depuis</span><select name="de" aria-label="Établissement source">{list.filter((e) => e.code !== etab).map((e) => <option key={e.code} value={e.code}>{e.code} · {e.name}</option>)}</select><button className="btn">Copier</button>
            </form>
          )}
          <form action={effacerObjectifs} style={{ marginTop: ".6rem" }}>
            <input type="hidden" name="annee" value={annee} /><input type="hidden" name="scenario" value={scenario} /><input type="hidden" name="etab" value={etab} /><input type="hidden" name="axe" value={axe} />
            <button className="btn btn-danger">Effacer cette grille</button>
          </form>
        </div>
      </div>
      </div>
    </>
  );
}
