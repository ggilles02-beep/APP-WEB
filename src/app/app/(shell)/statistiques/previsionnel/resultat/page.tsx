import { Fragment } from "react";
import { requireUser } from "@/lib/auth";
import { PrevOnglets } from "@/components/PrevOnglets";
import { PrevFiltres } from "@/components/PrevFiltres";
import { MOIS, eur, somme, synthese, zero, type Bilan, type Serie } from "@/lib/previsionnel";
import { filtresPrev, type SPPrev } from "../commun";

/** Compte de résultat prévisionnel (budget, réel, atterrissage) et seuil de rentabilité. */
export default async function ResultatPrev({ searchParams }: { searchParams: Promise<SPPrev> }) {
  const { tenant } = await requireUser();
  const sp = await searchParams;
  const { scenarios, annee, scenario, etab, etabs, nomEtab, qs } = filtresPrev(sp, tenant.settings);
  const S = await synthese(tenant, annee, scenario, etab);
  const vue = sp.vue === "reel" ? "reel" : sp.vue === "budget" ? "budget" : "atterrissage";
  const B: Bilan = vue === "reel" ? S.reel : vue === "budget" ? S.prev : S.proj;
  const cats = [...new Set([...S.prev.parCategorie.keys(), ...S.reel.parCategorie.keys()])];
  const catSerie = (c: string): Serie => vue === "budget" ? S.prev.parCategorie.get(c) ?? zero() : vue === "reel" ? S.reel.parCategorie.get(c) ?? zero() : (S.reel.parCategorie.get(c) ?? zero()).map((x, m) => (m < S.ecoules ? x : S.prev.parCategorie.get(c)?.[m] ?? 0));
  const row = (label: string, s: Serie, fort = false, neg = false) => (
    <tr style={fort ? { fontWeight: 700, background: "#f8fafc" } : undefined}>
      <td>{label}</td>{s.map((v, m) => <td key={m} className={`num${vue === "atterrissage" && m >= S.ecoules ? " futur" : ""}`} style={neg && v < 0 ? { color: "#b91c1c" } : undefined}>{v ? eur(v) : "—"}</td>)}
      <td className="num"><b>{eur(somme(s))}</b></td><td className="num">{somme(B.ca) ? `${((somme(s) / somme(B.ca)) * 100).toFixed(1)} %` : ""}</td>
    </tr>
  );
  const pm = vue === "budget" ? S.pmP : S.pmA;
  return (
    <>
      <h1>Résultat prévisionnel {annee} · {nomEtab}</h1>
      <PrevOnglets zone="statistiques" actif="resultat" qs={qs} />
      <PrevFiltres scenarios={scenarios} annee={annee} scenario={scenario} etab={etab} etabs={etabs} extra={
        <div className="field" style={{ margin: 0 }}><label htmlFor="pr-vue">Vue</label><select id="pr-vue" name="vue" defaultValue={vue}><option value="atterrissage">Atterrissage (réel puis prévu)</option><option value="budget">Budget (objectifs)</option><option value="reel">Réel seul</option></select></div>
      } />
      <div className="prev-kpis">
        <div className="prev-kpi"><small>Seuil de rentabilité</small><div className="v">{pm.seuil !== null ? eur(pm.seuil) : "—"}</div><small>CA HT à réaliser pour couvrir {eur(pm.fixes)} de charges fixes</small></div>
        <div className="prev-kpi"><small>Taux de marge sur coûts variables</small><div className="v">{pm.taux.toFixed(1)} %</div><small>(marge brute − charges variables) / CA</small></div>
        <div className="prev-kpi"><small>Point mort atteint le</small><div className={`v ${pm.date ? "prev-ok" : "prev-ko"}`}>{pm.date ?? "non atteint"}</div><small>cumul du CA mensuel</small></div>
        <div className="prev-kpi"><small>Marge de sécurité</small><div className={`v ${(pm.margeSecurite ?? 0) >= 0 ? "prev-ok" : "prev-ko"}`}>{pm.margeSecurite !== null ? eur(pm.margeSecurite) : "—"}</div><small>CA au-dessus du seuil</small></div>
        <div className="prev-kpi"><small>Résultat {vue === "budget" ? "budgété" : vue === "reel" ? "réel à date" : "attendu"}</small><div className={`v ${somme(B.resultat) >= 0 ? "prev-ok" : "prev-ko"}`}>{eur(somme(B.resultat))}</div><small>avant impôt sur les bénéfices</small></div>
      </div>
      <div className="grille-scroll">
        <table className="list prev-table">
          <thead><tr><th>Compte de résultat (HT)</th>{MOIS.map((m) => <th key={m} className="num">{m}</th>)}<th className="num">Total</th><th className="num">% CA</th></tr></thead>
          <tbody>
            {row("Chiffre d'affaires", B.ca, true)}
            {row("− Coût d'achat des ventes", B.achatsVendus)}
            {row("= Marge brute", B.marge, true)}
            {cats.map((c) => <Fragment key={c}>{row(`− ${c}`, catSerie(c))}</Fragment>)}
            {row("Total charges fixes", B.fixes, true)}
            {row("Total charges variables", B.variables, true)}
            {row("= Résultat", B.resultat, true, true)}
            {row("Résultat cumulé", B.resultat.map((_, m) => somme(B.resultat.slice(0, m + 1))), false, true)}
          </tbody>
        </table>
      </div>
      {vue !== "budget" && S.reel.nonPointees > 0 && <p className="muted">{S.reel.nonPointees} charge(s) des mois écoulés non pointée(s) : le prévu est repris.</p>}
    </>
  );
}
