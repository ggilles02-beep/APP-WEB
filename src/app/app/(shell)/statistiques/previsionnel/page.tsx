import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { PrevOnglets } from "@/components/PrevOnglets";
import { BarresPrev, PrevFiltres } from "@/components/PrevFiltres";
import { INDICATEURS, MOIS, eur, fmt, libScenario, somme, synthese } from "@/lib/previsionnel";
import { couleur, ecartTxt, pctTxt } from "@/lib/previsionnel-ui";
import { filtresPrev, type SPPrev } from "./commun";

/** Statistics › Prévisionnel : objectifs comparés au réalisé, atterrissage, résultat, point mort, trésorerie et alertes. */
export default async function TableauPrev({ searchParams }: { searchParams: Promise<SPPrev> }) {
  const { tenant } = await requireUser();
  const sp = await searchParams;
  const { scenarios, annee, scenario, etab, etabs, nomEtab, qs } = filtresPrev(sp, tenant.settings);
  const S = await synthese(tenant, annee, scenario, etab);
  const indic = INDICATEURS.some((i) => i.key === sp.indic) ? sp.indic! : "ca_ht";
  const L = (k: string) => S.lignes.find((l) => l.key === k)!;
  const li = L(indic);
  const resP = S.prev.resultat.reduce((a, x, m) => a + (m < S.ecoules ? x : 0), 0);
  const resR = S.reel.resultat.reduce((a, x, m) => a + (m < S.ecoules ? x : 0), 0);
  const kpi = (titre: string, v: string, sous: string, cls = "") => <div className="prev-kpi"><small>{titre}</small><div className={`v ${cls}`}>{v}</div><small>{sous}</small></div>;
  const ca = L("ca_ht"), mg = L("marge");
  return (
    <>
      <div className="row"><h1>Prévisionnel {annee} · {nomEtab}</h1><span className="spacer" /><a className="btn no-print" href={`/app/statistiques/previsionnel/export?${qs}`}>Export CSV</a></div>
      <PrevOnglets zone="statistiques" actif="bord" qs={qs} />
      <PrevFiltres scenarios={scenarios} annee={annee} scenario={scenario} etab={etab} etabs={etabs} />
      {S.derive && <p className="muted">Scénario « {libScenario(tenant.settings, scenario)} » calculé à partir des objectifs du scénario « {libScenario(tenant.settings, S.base ?? "realiste")} » et de ses hypothèses.</p>}
      <div className="prev-kpis">
        {kpi("CA HT cumulé", eur(ca.reelCumul), `objectif à date ${eur(ca.objCumul)} · ${pctTxt(ca.atteinte)}`, couleur(ca.atteinte))}
        {kpi("Atterrissage CA fin d'année", eur(ca.atterrissage), `objectif annuel ${eur(ca.objAnnuel)}`, couleur(ca.objAnnuel ? (ca.atterrissage / ca.objAnnuel) * 100 : null))}
        {kpi("Marge brute cumulée", eur(mg.reelCumul), `objectif ${eur(mg.objCumul)} · taux ${ca.reelCumul ? ((mg.reelCumul / ca.reelCumul) * 100).toFixed(1) : "0"} %`, couleur(mg.atteinte))}
        {kpi("Résultat cumulé", eur(resR), `prévu à date ${eur(resP)}`, resR >= resP ? "prev-ok" : resR >= 0 ? "prev-moyen" : "prev-ko")}
        {kpi("Résultat prévu fin d'année", eur(somme(S.proj.resultat)), `budget ${eur(somme(S.prev.resultat))} (atterrissage : réel + prévu)`, somme(S.proj.resultat) >= 0 ? "prev-ok" : "prev-ko")}
        {kpi("Point mort", S.pmA.date ?? (S.pmA.seuil === null ? "—" : "non atteint"), S.pmA.seuil !== null ? `seuil ${eur(S.pmA.seuil)} de CA` : "taux de marge nul", S.pmA.date ? "prev-ok" : "prev-ko")}
        {kpi("Pièces d'achat engagées", eur(S.piecesAchat.total), S.piecesAchat.enRetard ? `dont ${eur(S.piecesAchat.enRetard)} à échéance dépassée` : `${S.piecesAchat.pieces.length} pièce(s) à payer`, S.piecesAchat.enRetard ? "prev-ko" : "")}
        {kpi("Trésorerie fin d'année", eur(S.treso.fin[11]), `point bas ${eur(Math.min(...S.treso.fin))}`, S.treso.fin[11] >= 0 ? "prev-ok" : "prev-ko")}
      </div>
      {S.alertes.length > 0 && (
        <>
          <h2>Alertes ({S.alertes.length})</h2>
          <ul className="prev-alertes">{S.alertes.slice(0, 30).map((a, i) => <li key={i} className={a.niveau}>{a.texte}{a.lien && <> · <Link href={a.lien}>voir</Link></>}</li>)}</ul>
        </>
      )}
      <h2>Objectifs et réalisé à date</h2>
      <table className="list">
        <thead><tr><th>Indicateur</th><th className="num">Objectif à date</th><th className="num">Réalisé</th><th className="num">Écart</th><th className="num">Atteinte</th><th className="num">Objectif annuel</th><th className="num">Atterrissage</th></tr></thead>
        <tbody>{S.lignes.map((l) => {
          const inv = l.key === "achats_ht" || l.key === "stock";
          return (
            <tr key={l.key}>
              <td><Link href={`/app/statistiques/previsionnel?${qs}&indic=${l.key}`}>{l.label}</Link></td>
              <td className="num">{fmt(l.key, l.objCumul)}</td><td className="num"><b>{fmt(l.key, l.reelCumul)}</b></td>
              <td className={`num ${couleur(l.atteinte, inv)}`}>{ecartTxt(l.key, l.reelCumul, l.objCumul)}</td>
              <td className={`num ${couleur(l.atteinte, inv)}`}>{pctTxt(l.atteinte)}</td>
              <td className="num">{fmt(l.key, l.objAnnuel)}</td><td className="num">{fmt(l.key, l.atterrissage)}</td>
            </tr>
          );
        })}</tbody>
      </table>
      <h2 style={{ marginTop: "1.2rem" }}>{li.label} mois par mois</h2>
      <BarresPrev obj={li.obj} reel={li.reel} ecoules={S.ecoules} titre={`${li.label} ${annee}`} />
      <div className="grille-scroll" style={{ marginTop: ".6rem" }}>
        <table className="list prev-table">
          <thead><tr><th /> {MOIS.map((m) => <th key={m} className="num">{m}</th>)}<th className="num">Total</th></tr></thead>
          <tbody>
            <tr><td>Objectif</td>{li.obj.map((v, m) => <td key={m} className="num">{fmt(indic, v)}</td>)}<td className="num"><b>{fmt(indic, li.objAnnuel)}</b></td></tr>
            <tr><td>Réalisé</td>{li.reel.map((v, m) => <td key={m} className={`num${m >= S.ecoules ? " futur" : ""}`}>{m < S.ecoules ? fmt(indic, v) : "…"}</td>)}<td className="num"><b>{fmt(indic, li.reelCumul)}</b></td></tr>
            <tr><td>Écart</td>{li.reel.map((v, m) => <td key={m} className={`num ${m < S.ecoules ? couleur(li.obj[m] ? (v / li.obj[m]) * 100 : null, indic === "achats_ht" || indic === "stock") : "futur"}`}>{m < S.ecoules ? ecartTxt(indic, v, li.obj[m]) : ""}</td>)}<td /></tr>
            <tr><td>Atteinte</td>{li.reel.map((v, m) => <td key={m} className="num">{m < S.ecoules && li.obj[m] ? `${((v / li.obj[m]) * 100).toFixed(0)} %` : ""}</td>)}<td /></tr>
          </tbody>
        </table>
      </div>
      <p className="muted" style={{ fontSize: ".85rem", marginTop: ".6rem" }}>Atterrissage : réalisé à date + objectifs des mois restants corrigés du taux d&apos;atteinte constaté. Le mois en cours est comparé au prorata des jours écoulés. Les ventes négoce, les achats et le stock sont rattachés à l&apos;établissement du dépôt principal.</p>
    </>
  );
}
