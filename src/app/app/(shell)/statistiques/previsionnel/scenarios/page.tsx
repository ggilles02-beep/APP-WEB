import { requireUser } from "@/lib/auth";
import { PrevOnglets } from "@/components/PrevOnglets";
import { PrevFiltres } from "@/components/PrevFiltres";
import { SCENARIOS, eur, somme, synthese } from "@/lib/previsionnel";
import { filtresPrev, type SPPrev } from "../commun";

/** Comparaison des trois scénarios : CA, marge, charges, résultat, point mort, trésorerie, et position du réalisé. */
export default async function ScenariosPrev({ searchParams }: { searchParams: Promise<SPPrev> }) {
  const { tenant } = await requireUser();
  const sp = await searchParams;
  const { annee, scenario, etab, etabs, nomEtab, qs } = filtresPrev(sp, tenant.settings);
  const all = await Promise.all(SCENARIOS.map((s) => synthese(tenant, annee, s.key, etab)));
  const L = (i: number, k: string) => all[i].lignes.find((l) => l.key === k)!;
  const lignes: [string, (i: number) => string][] = [
    ["Chiffre d'affaires HT", (i) => eur(L(i, "ca_ht").objAnnuel)],
    ["Marge brute", (i) => eur(L(i, "marge").objAnnuel)],
    ["Taux de marge", (i) => (L(i, "ca_ht").objAnnuel ? `${((L(i, "marge").objAnnuel / L(i, "ca_ht").objAnnuel) * 100).toFixed(1)} %` : "—")],
    ["Charges fixes", (i) => eur(somme(all[i].prev.fixes))],
    ["Charges variables", (i) => eur(somme(all[i].prev.variables))],
    ["Résultat", (i) => eur(somme(all[i].prev.resultat))],
    ["Seuil de rentabilité", (i) => (all[i].pmP.seuil !== null ? eur(all[i].pmP.seuil!) : "—")],
    ["Point mort atteint le", (i) => all[i].pmP.date ?? "non atteint"],
    ["Achats HT", (i) => eur(L(i, "achats_ht").objAnnuel)],
    ["Trésorerie fin d'année", (i) => eur(all[i].treso.fin[11])],
    ["Point bas de trésorerie", (i) => eur(Math.min(...all[i].treso.fin))],
    ["Atteinte du CA à date", (i) => (L(i, "ca_ht").atteinte === null ? "—" : `${L(i, "ca_ht").atteinte!.toFixed(0)} %`)],
  ];
  const ca = L(1, "ca_ht").reelCumul;
  const proche = all.map((s, i) => ({ i, d: Math.abs((s.lignes.find((l) => l.key === "ca_ht")!.objCumul || 0) - ca) })).sort((a, b) => a.d - b.d)[0];
  return (
    <>
      <h1>Scénarios {annee} · {nomEtab}</h1>
      <PrevOnglets zone="statistiques" actif="scenarios" qs={qs} />
      <PrevFiltres annee={annee} scenario={scenario} etab={etab} etabs={etabs} />
      {ca > 0 && <p className="card">À date, le CA réalisé ({eur(ca)}) est le plus proche du scénario <b>{SCENARIOS[proche.i].label.toLowerCase()}</b>.</p>}
      <table className="list">
        <thead><tr><th>Budget annuel</th>{SCENARIOS.map((s) => <th key={s.key} className="num">{s.label}{all[SCENARIOS.indexOf(s)].derive ? " (calculé)" : ""}</th>)}</tr></thead>
        <tbody>{lignes.map(([l, f]) => <tr key={l}><td>{l}</td>{SCENARIOS.map((s, i) => <td key={s.key} className="num" style={s.key === scenario ? { fontWeight: 700 } : undefined}>{f(i)}</td>)}</tr>)}</tbody>
      </table>
      <p className="muted" style={{ fontSize: ".85rem", marginTop: ".6rem" }}>Un scénario sans objectifs propres est calculé à partir du réaliste avec les coefficients des réglages. Les charges fixes sont les mêmes dans les trois scénarios ; les charges variables suivent le CA.</p>
    </>
  );
}
