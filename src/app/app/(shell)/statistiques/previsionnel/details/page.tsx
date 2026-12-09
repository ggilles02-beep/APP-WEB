import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { PrevOnglets } from "@/components/PrevOnglets";
import { PrevFiltres } from "@/components/PrevFiltres";
import { MOIS, configPrev, eur, lireBudgets, moisEcoules, obj, prorataMoisCourant, realise, semaineIso, somme, sousReel, zero } from "@/lib/previsionnel";
import { couleur, pctTxt } from "@/lib/previsionnel-ui";
import { filtresPrev, type SPPrev } from "../commun";

/** Objectifs détaillés : par famille d'articles, par vendeur, ou par semaine (objectif mensuel réparti au jour). */
export default async function DetailsPrev({ searchParams }: { searchParams: Promise<SPPrev> }) {
  const { tenant } = await requireUser();
  const sp = await searchParams;
  const { scenarios, annee, scenario, etab, etabs, nomEtab, qs } = filtresPrev(sp, tenant.settings);
  const axe = sp.axe === "vendeur" ? "vendeur" : sp.axe === "semaine" ? "semaine" : "famille";
  const cfg = configPrev(tenant.settings);
  const [R, { b }] = await Promise.all([realise(tenant, annee), lireBudgets(tenant.id, annee, scenario, etab, cfg)]);
  const ecoules = moisEcoules(annee);
  const pr = prorataMoisCourant(annee);
  const poids = (m: number) => (m < ecoules - 1 ? 1 : m === ecoules - 1 ? pr : 0);
  const onglets = (
    <div className="tabs" style={{ marginBottom: ".6rem" }}>
      {[["famille", "Par famille"], ["vendeur", "Par vendeur"], ["semaine", "Par semaine"]].map(([k, l]) => <Link key={k} className={`tab${axe === k ? " on" : ""}`} href={`/app/statistiques/previsionnel/details?${qs}&axe=${k}`}>{l}</Link>)}
    </div>
  );
  let corps: React.ReactNode;
  if (axe === "semaine") {
    // Objectif hebdomadaire = objectifs mensuels répartis au prorata des jours de la semaine dans chaque mois.
    const oMois = obj(b, "ca_ht");
    const objSem = Array(54).fill(0);
    for (let d = new Date(Date.UTC(annee, 0, 1)); d.getUTCFullYear() === annee; d = new Date(d.getTime() + 86400000)) {
      const w = semaineIso(d);
      if (w.an !== annee) continue;
      const m = d.getUTCMonth();
      objSem[w.s] += oMois[m] / new Date(Date.UTC(annee, m + 1, 0)).getUTCDate();
    }
    const reel = Array(54).fill(0);
    for (const [e, s] of R.semaines) if (!etab || e === etab) s.forEach((v, i) => (reel[i] += v));
    const auj = semaineIso(new Date());
    const derniere = auj.an > annee ? 53 : auj.an < annee ? 0 : auj.s;
    const sems = Array.from({ length: 53 }, (_, i) => i + 1).filter((s) => objSem[s] || reel[s]);
    corps = (
      <table className="list prev-table">
        <thead><tr><th>Semaine</th><th className="num">Objectif CA HT</th><th className="num">Réalisé</th><th className="num">Écart</th><th className="num">Atteinte</th><th className="num">Cumul objectif</th><th className="num">Cumul réalisé</th></tr></thead>
        <tbody>{sems.map((s) => {
          const o = Math.round(objSem[s]); const r = reel[s]; const p = o ? (r / o) * 100 : null;
          const co = sems.filter((x) => x <= s).reduce((a, x) => a + objSem[x], 0), cr = sems.filter((x) => x <= s).reduce((a, x) => a + reel[x], 0);
          return <tr key={s}><td>S{String(s).padStart(2, "0")}</td><td className="num">{eur(o)}</td><td className={`num${s > derniere ? " futur" : ""}`}>{s <= derniere ? eur(r) : "…"}</td><td className={`num ${s < derniere ? couleur(p) : ""}`}>{s <= derniere ? eur(r - o) : ""}</td><td className={`num ${s < derniere ? couleur(p) : ""}`}>{s <= derniere ? pctTxt(p) : ""}</td><td className="num">{eur(Math.round(co))}</td><td className="num">{s <= derniere ? eur(cr) : ""}</td></tr>;
        })}</tbody>
      </table>
    );
  } else {
    const sr = sousReel(R, axe, etab);
    const cles = new Set<string>(sr.keys());
    for (const k of b.keys()) if (k.startsWith(`${axe}|`)) cles.add(k.split("|")[1]);
    const lignes = [...cles].map((c) => {
      const o = obj(b, "ca_ht", axe, c), r = (sr.get(c)?.ca_ht ?? zero()).map((x, m) => (m < ecoules ? x : 0));
      const oc = o.reduce((a, x, m) => a + x * poids(m), 0), rc = somme(r);
      const om = obj(b, "marge", axe, c), rm = somme((sr.get(c)?.marge ?? zero()).slice(0, ecoules));
      return { c, o, r, oc, rc, an: somme(o), p: oc ? (rc / oc) * 100 : null, omc: om.reduce((a, x, m) => a + x * poids(m), 0), rm, tickets: somme((sr.get(c)?.tickets ?? zero()).slice(0, ecoules)) };
    }).sort((x, y) => y.rc - x.rc);
    corps = (
      <div className="grille-scroll">
        <table className="list prev-table">
          <thead><tr><th>{axe === "famille" ? "Famille" : "Vendeur"}</th><th className="num">Objectif CA à date</th><th className="num">CA réalisé</th><th className="num">Atteinte</th><th className="num">Objectif annuel</th><th className="num">{axe === "famille" ? "Marge (obj. / réel)" : "Ventes"}</th>{MOIS.map((m) => <th key={m} className="num">{m}</th>)}</tr></thead>
          <tbody>{lignes.map((l) => (
            <tr key={l.c}>
              <td>{l.c}</td><td className="num">{eur(Math.round(l.oc))}</td><td className="num"><b>{eur(l.rc)}</b></td><td className={`num ${couleur(l.p)}`}>{pctTxt(l.p)}</td><td className="num">{eur(l.an)}</td>
              <td className="num">{axe === "famille" ? `${eur(Math.round(l.omc))} / ${eur(l.rm)}` : l.tickets}</td>
              {l.r.map((v, m) => <td key={m} className={`num ${m < ecoules ? couleur(l.o[m] ? (v / (l.o[m] * poids(m) || 1)) * 100 : null) : "futur"}`} title={`Objectif ${eur(l.o[m])}`}>{m < ecoules ? eur(v) : eur(l.o[m])}</td>)}
            </tr>
          ))}</tbody>
        </table>
      </div>
    );
    if (!lignes.length) corps = <p className="card muted">Pas encore de ventes ni d&apos;objectifs {axe === "famille" ? "par famille" : "par vendeur"}.</p>;
  }
  return (
    <>
      <h1>Prévisionnel détaillé {annee} · {nomEtab}</h1>
      <PrevOnglets zone="statistiques" actif="details" qs={qs} />
      <PrevFiltres scenarios={scenarios} annee={annee} scenario={scenario} etab={etab} etabs={etabs} extra={<input type="hidden" name="axe" value={axe} />} />
      {onglets}
      {corps}
      <p className="muted" style={{ fontSize: ".85rem", marginTop: ".6rem" }}>Mois écoulés : réalisé (couleur selon l&apos;objectif du mois) ; mois à venir en gris : objectif. Objectifs par famille et par vendeur à saisir dans Paramètres › Prévisionnel.</p>
    </>
  );
}
