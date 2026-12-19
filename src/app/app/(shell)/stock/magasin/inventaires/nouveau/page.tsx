import { FUSEAU } from "@/lib/fuseau";
import Link from "next/link";
import { requireAction } from "@/lib/auth";
import { articleRows } from "@/lib/recherche";
import { lirePreference } from "@/app/app/preferences-actions";
import { perimetreCaisse } from "@/lib/inventaire-caisse";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import { CriteresInventaire } from "@/components/CriteresInventaire";
import { cycleInventaire, dansLeCycle, derniersComptages } from "@/lib/inventaire-tournant";
import { valeurCritere } from "@/lib/inventaire-criteres";

type SP = Record<string, string | undefined>;
const aujourdhui = () => new Date().toLocaleDateString("fr-CA", { timeZone: FUSEAU });
const fr = (d: string) => d.split("-").reverse().join("/");

/** Création d'une liste d'inventaire en caisse : les mêmes critères que le back office ; le magasin et le dépôt sont ceux de la caisse. */
export default async function NouvelInventaireCaisse({ searchParams }: { searchParams: Promise<SP> }) {
  const { tenant } = await requireAction("inventaireCaisse");
  const sp = await searchParams;
  const per = await lirePreference("etablissement").then((p) => perimetreCaisse(tenant.settings, p as string | null));
  const { rows, conf } = await articleRows(tenant.id, tenant.settings, tenant.metier);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const total = sp.type === "total";
  const premiere = sp.type === undefined;
  const cycle = cycleInventaire(tenant.settings);
  const jour = aujourdhui();
  const dernier = await derniersComptages(tenant.id, per.etab, per.depot);
  // Couverture du cycle par famille : articles suivis en stock, comptés depuis moins de `cycle` jours.
  const suivis = rows.filter((r) => r.stock !== null && r.nbDecl === 0 && (r.active || (r.stock ?? 0) !== 0));
  const fam = new Map<string, { n: number; faits: number; der: string }>();
  for (const r of suivis) {
    const f = valeurCritere(byId, r, "famille") || "Sans famille";
    const e = fam.get(f) ?? { n: 0, faits: 0, der: "" };
    e.n++;
    const d = dernier.get(r.id);
    if (dansLeCycle(d, cycle, jour)) e.faits++;
    if (d && d > e.der) e.der = d;
    fam.set(f, e);
  }
  const lignes = [...fam.entries()].sort((a, b) => a[0].localeCompare(b[0], "fr"));
  const nTot = suivis.length, nFaits = lignes.reduce((s, [, e]) => s + e.faits, 0);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date! : jour;
  return (
    <>
      <div className="row" style={{ margin: ".1rem 0" }}><h1 style={{ margin: 0 }}>Nouvel inventaire</h1><span className="muted">Magasin {per.etab} · {per.etabName} · dépôt {per.depot}</span></div>
      {sp.err === "vide" && <p className="error">Aucun article choisi.</p>}
      <div className="inv-caisse-2col">
        <form method="get" action="/app/stock/magasin/inventaires/liste" className="inv-fen inv-caisse-form">
          <ZoneAjustee reserve={95}>
          <section className="inv-bloc">
            <h2>Inventaire</h2>
            <div className="inv-grille inv-trois">
              <div className="field"><label htmlFor="inv-date">Date</label><input id="inv-date" type="date" name="date" defaultValue={date} /></div>
              <div className="field"><label htmlFor="inv-type">Type</label>
                <select id="inv-type" name="type" defaultValue={total ? "total" : "tournant"}><option value="tournant">Tournant</option><option value="total">Total</option></select>
              </div>
              <div className="field"><label htmlFor="inv-label">Libellé</label><input id="inv-label" name="label" defaultValue={sp.label ?? ""} placeholder="Ex. Rayon chaussures" /></div>
              <label className="chk inv-large"><input type="checkbox" name="exclure" value="1" defaultChecked={premiere || sp.exclure === "1"} /><span>Exclure les articles déjà comptés depuis moins de {cycle} jours</span></label>
            </div>
          </section>
          {!total && <CriteresInventaire rows={rows} dimOpts={conf.dimOpts} sp={sp} />}
          </ZoneAjustee>
          <div className="inv-pied">
            <Link className="btn" href="/app/stock/magasin/inventaires">Annuler</Link>
            <button className="btn btn-primary">Créer la liste</button>
          </div>
        </form>
        <section className="inv-bloc inv-couverture">
          <h2>Couverture du cycle ({cycle} jours)</h2>
          <p className="inv-couv-tot"><b>{nFaits}</b> / {nTot} article(s) comptés <span className="muted">({nTot ? Math.round((nFaits / nTot) * 100) : 0} %)</span></p>
          <div className="inv-couv-zone">
            <table className="list">
              <thead><tr><th>Famille</th><th className="num">Comptés</th><th className="num">Reste</th><th>Dernier</th></tr></thead>
              <tbody>
                {lignes.map(([f, e]) => (
                  <tr key={f}><td>{f}</td><td className="num">{e.faits} / {e.n}</td><td className="num">{e.n - e.faits}</td><td>{e.der ? fr(e.der) : "—"}</td></tr>
                ))}
                {!lignes.length && <tr><td colSpan={4} className="muted">Aucun article suivi.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}
