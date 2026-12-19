import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { PrevOnglets } from "@/components/PrevOnglets";
import { PrevFiltres } from "@/components/PrevFiltres";
import { besoinsReassort, configPrev, eur, lireBudgets, moisEcoules, obj, realise, serieReel } from "@/lib/previsionnel";
import { filtresPrev, type SPPrev } from "../commun";
import { commandesPrevision } from "../actions";

/** Besoins de réassort tirés des prévisions : ventes récentes × tendance des objectifs × couverture − stock − en commande. */
export default async function ReassortPrev({ searchParams }: { searchParams: Promise<SPPrev & { ok?: string }> }) {
  const { tenant, ecrire } = await requireUser();
  const sp = await searchParams;
  const { scenarios, annee, scenario, etab, etabs, qs } = filtresPrev(sp, tenant.settings);
  const cfg = configPrev(tenant.settings);
  const [R, { b }] = await Promise.all([realise(tenant, annee), lireBudgets(tenant.id, annee, scenario, etab, cfg)]);
  // Tendance : objectif CA du mois à venir / CA moyen des 3 derniers mois écoulés (borné 0,5 – 3).
  const e = moisEcoules(annee);
  const caR = serieReel(R, "ca_ht", etab);
  const derniers = caR.slice(Math.max(0, e - 3), e).filter((x) => x > 0);
  const moy = derniers.length ? derniers.reduce((a, x) => a + x, 0) / derniers.length : 0;
  const prochain = obj(b, "ca_ht")[Math.min(11, e)] ?? 0;
  const coef = moy && prochain ? Math.max(0.5, Math.min(3, prochain / moy)) : 1;
  const besoins = await besoinsReassort(tenant, R, coef);
  const parF = new Map<string, typeof besoins>();
  for (const l of besoins) parF.set(l.fournisseur, [...(parF.get(l.fournisseur) ?? []), l]);
  const total = besoins.reduce((a, l) => a + l.besoin * (l.paCents ?? 0), 0);
  return (
    <>
      <h1>Besoins de réassort prévisionnels</h1>
      <div className="onglets-bloc">
      <PrevOnglets zone="statistiques" actif="reassort" qs={qs} />
      <PrevFiltres scenarios={scenarios} annee={annee} scenario={scenario} etab={etab} etabs={etabs} />
      {sp.ok && <p className="ok">✅ {sp.ok}</p>}
      <p className="muted">Couverture visée : <b>{cfg.couverture} jours</b> de vente. Tendance des objectifs : <b>×{coef.toFixed(2)}</b> {moy && prochain ? `(objectif du mois prochain ${eur(prochain)} / moyenne des 3 derniers mois ${eur(Math.round(moy))})` : "(pas d'objectif ou d'historique : ventes récentes reprises telles quelles)"}. Achats à prévoir : <b>{eur(total)} HT</b>.</p>
      {besoins.length ? (
        <form action={commandesPrevision}>
          <input type="hidden" name="coef" value={coef} />
          <input type="hidden" name="annee" value={annee} />
          {[...parF.entries()].map(([f, ls]) => (
            <details key={f} className="card ach-groupe" open={parF.size <= 4}>
              <summary><label><input type="checkbox" name="fournisseur" value={f} defaultChecked={f !== "(sans fournisseur)"} disabled={f === "(sans fournisseur)"} /> <b>{f}</b></label> <span className="muted">· {ls.length} article(s) · {eur(ls.reduce((a, l) => a + l.besoin * (l.paCents ?? 0), 0))} HT</span></summary>
              <table className="list an-liste">
                <thead><tr><th>Article</th><th>Code</th><th className="num">Ventes 90 j</th><th className="num">Prévu {cfg.couverture} j</th><th className="num">Stock</th><th className="num">En commande</th><th className="num">Besoin</th><th className="num">PA HT</th></tr></thead>
                <tbody>{ls.map((l) => <tr key={l.productId}><td>{l.name}</td><td>{l.sku ?? "—"}</td><td className="num">{l.vente90}</td><td className="num">{((l.vente90 / 90) * cfg.couverture * coef).toFixed(1)}</td><td className="num">{l.stock}</td><td className="num">{l.enCommande || "—"}</td><td className="num"><b>{l.besoin}</b></td><td className="num">{l.paCents != null ? eur(l.paCents) : "—"}</td></tr>)}</tbody>
              </table>
            </details>
          ))}
          {ecrire && <div className="soc-actions" style={{ marginTop: "1rem" }}><button className="btn btn-primary">Créer les commandes brouillon des fournisseurs cochés</button></div>}
        </form>
      ) : <p className="card muted">Aucun besoin : le stock et les commandes en cours couvrent les ventes prévues. Le réassort au seuil d&apos;alerte reste dans <Link href="/app/achats/generation#reassort">Achat › Génération</Link>.</p>}
      </div>
    </>
  );
}
