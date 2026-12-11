import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { PrevOnglets } from "@/components/PrevOnglets";
import { PrevFiltres } from "@/components/PrevFiltres";
import { MOIS, eur, somme, synthese } from "@/lib/previsionnel";
import { filtresPrev, type SPPrev } from "../commun";

/** Comparaison côte à côte des scénarios choisis : CA, marge, charges, résultat, point mort, trésorerie, et position du réalisé. */
export default async function ScenariosPrev({ searchParams }: { searchParams: Promise<SPPrev & { sc?: string | string[] }> }) {
  const { tenant } = await requireUser();
  const sp = await searchParams;
  const { scenarios, annee, scenario, etab, etabs, nomEtab, qs } = filtresPrev(sp, tenant.settings);
  const demandes = (Array.isArray(sp.sc) ? sp.sc : sp.sc ? [sp.sc] : []).filter((k) => scenarios.some((s) => s.key === k));
  const choisis = demandes.length ? scenarios.filter((s) => demandes.includes(s.key)) : scenarios.slice(0, 6);
  const all = await Promise.all(choisis.map((s) => synthese(tenant, annee, s.key, etab)));
  const L = (i: number, k: string) => all[i].lignes.find((l) => l.key === k)!;
  const ref0 = 0;
  const lignes: [string, (i: number) => number | string, boolean?][] = [
    ["Chiffre d'affaires HT", (i) => L(i, "ca_ht").objAnnuel, true],
    ["Marge brute", (i) => L(i, "marge").objAnnuel, true],
    ["Taux de marge", (i) => (L(i, "ca_ht").objAnnuel ? `${((L(i, "marge").objAnnuel / L(i, "ca_ht").objAnnuel) * 100).toFixed(1)} %` : "—")],
    ["Achats HT", (i) => L(i, "achats_ht").objAnnuel, true],
    ["Charges fixes", (i) => somme(all[i].prev.fixes), true],
    ["Charges variables", (i) => somme(all[i].prev.variables), true],
    ["Résultat", (i) => somme(all[i].prev.resultat), true],
    ["Résultat attendu (réel + prévu)", (i) => somme(all[i].proj.resultat), true],
    ["Seuil de rentabilité", (i) => all[i].pmP.seuil ?? "—", true],
    ["Point mort atteint le", (i) => all[i].pmP.date ?? "non atteint"],
    ["Trésorerie fin d'année", (i) => all[i].treso.fin[11], true],
    ["Point bas de trésorerie", (i) => Math.min(...all[i].treso.fin), true],
    ["Atteinte du CA à date", (i) => (L(i, "ca_ht").atteinte === null ? "—" : `${L(i, "ca_ht").atteinte!.toFixed(0)} %`)],
  ];
  const ca = all[0] ? L(0, "ca_ht").reelCumul : 0;
  const proche = all.map((s, i) => ({ i, d: Math.abs(s.lignes.find((l) => l.key === "ca_ht")!.objCumul - ca) })).sort((a, b) => a.d - b.d)[0];
  const val = (v: number | string) => (typeof v === "number" ? eur(v) : v);
  return (
    <>
      <h1>Comparaison des scénarios {annee} · {nomEtab}</h1>
      <PrevOnglets zone="statistiques" actif="scenarios" qs={qs} />
      <PrevFiltres scenarios={scenarios} annee={annee} scenario={scenario} etab={etab} etabs={etabs} extra={
        <div className="field" style={{ margin: 0 }}>
          <span className="muted" style={{ display: "block", fontSize: ".84rem" }}>Scénarios à comparer</span>
          <span className="row" style={{ gap: ".7rem", flexWrap: "wrap" }}>{scenarios.map((s) => <label key={s.key} className="row" style={{ gap: ".25rem", margin: 0 }}><input type="checkbox" name="sc" value={s.key} defaultChecked={choisis.some((c) => c.key === s.key)} />{s.label}</label>)}</span>
        </div>
      } />
      {ca > 0 && proche && <p className="card">À date, le CA réalisé ({eur(ca)}) est le plus proche du scénario <b>{choisis[proche.i].label}</b>.</p>}
      <div className="grille-scroll">
        <table className="list prev-table">
          <thead><tr><th>Budget annuel</th>{choisis.map((s, i) => <th key={s.key} className="num">{s.label}{all[i].derive ? " ·" : ""}</th>)}{choisis.length > 1 && <th className="num">Écart {choisis[choisis.length - 1].label} / {choisis[0].label}</th>}</tr></thead>
          <tbody>{lignes.map(([l, f, money]) => {
            const a = f(ref0), z = f(choisis.length - 1);
            return (
              <tr key={l}><td>{l}</td>{choisis.map((s, i) => { const v = f(i); return <td key={s.key} className="num" style={{ fontWeight: s.key === scenario ? 700 : undefined, color: typeof v === "number" && v < 0 ? "#b91c1c" : undefined }}>{val(v)}</td>; })}
                {choisis.length > 1 && <td className="num muted">{money && typeof a === "number" && typeof z === "number" ? `${z - a >= 0 ? "+" : ""}${eur(z - a)}` : ""}</td>}
              </tr>
            );
          })}</tbody>
        </table>
      </div>
      <h2 style={{ marginTop: "1.2rem" }}>Résultat cumulé et trésorerie, mois par mois</h2>
      <div className="grille-scroll">
        <table className="list prev-table">
          <thead><tr><th>Scénario</th>{MOIS.map((m) => <th key={m} className="num">{m}</th>)}</tr></thead>
          <tbody>
            {choisis.map((s, i) => <tr key={`r${s.key}`}><td>Résultat cumulé · {s.label}</td>{all[i].prev.resultat.map((_, m) => { const v = somme(all[i].prev.resultat.slice(0, m + 1)); return <td key={m} className="num" style={v < 0 ? { color: "#b91c1c" } : undefined}>{eur(v)}</td>; })}</tr>)}
            {choisis.map((s, i) => <tr key={`t${s.key}`}><td>Trésorerie · {s.label}</td>{all[i].treso.fin.map((v, m) => <td key={m} className="num" style={v < 0 ? { color: "#b91c1c" } : undefined}>{eur(v)}</td>)}</tr>)}
          </tbody>
        </table>
      </div>
      <p className="muted" style={{ fontSize: ".85rem", marginTop: ".6rem" }}>« · » : scénario sans objectifs propres, calculé depuis son scénario de base et ses hypothèses (CA, achats, charges, charge en plus). Crée et modifie les scénarios dans <Link href="/app/parametres/previsionnel/reglages#scenarios">Paramètres › Prévisionnel › Réglages</Link>.</p>
    </>
  );
}
