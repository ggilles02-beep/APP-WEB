import Link from "next/link";
import { requireManager } from "@/lib/auth";
import { PrevOnglets } from "@/components/PrevOnglets";
import { CATEGORIES_CHARGES, PERIODICITES, chargePrevue, eur, etabsDe, lireCharges, somme } from "@/lib/previsionnel";
import { chargesTypes, enregistrerCharge, supprimerCharge } from "../actions";

/** Paramètres › Prévisionnel › Charges prévues : fixes (montant, périodicité) ou variables (% du CA), par établissement. */
export default async function ChargesPrev({ searchParams }: { searchParams: Promise<{ id?: string; nouvelle?: string; ok?: string; err?: string }> }) {
  const { tenant } = await requireManager();
  const sp = await searchParams;
  const annee = new Date().getFullYear();
  const { list, reel } = await lireCharges(tenant.id, annee);
  void reel;
  const { list: etabs, nom } = etabsDe(tenant.settings);
  const c = sp.id ? list.find((x) => x.id === sp.id) : undefined;
  const form = sp.nouvelle || c;
  const annuel = (x: (typeof list)[number]) => (x.nature === "fixe" ? somme(Array.from({ length: 12 }, (_, m) => chargePrevue(x, annee, m, 0))) : 0);
  const totFixe = list.filter((x) => x.actif).reduce((a, x) => a + annuel(x), 0);
  return (
    <>
      <h1>Prévisionnel : charges</h1>
      <div className="onglets-bloc">
      <PrevOnglets zone="parametres" actif="charges" />
      {sp.ok && <p className="ok">✅ {sp.ok}</p>}
      {sp.err === "libelle" && <p className="error">Indique le libellé de la charge.</p>}
      <div className="row" style={{ gap: ".5rem", marginBottom: ".8rem" }}>
        <Link className="btn btn-primary" href="/app/parametres/previsionnel/charges?nouvelle=1">+ Nouvelle charge</Link>
        <form action={chargesTypes}><button className="btn">Ajouter les charges types</button></form>
        <span className="muted" style={{ alignSelf: "center" }}>Charges fixes prévues {annee} : <b>{eur(totFixe)} HT</b> · les charges variables suivent le CA (en % du CA HT).</span>
      </div>
      {form && (
        <form action={enregistrerCharge} className="card" style={{ marginBottom: "1rem" }}>
          <input type="hidden" name="id" value={c?.id ?? ""} />
          <h3 style={{ marginTop: 0 }}>{c ? `Modifier « ${c.libelle} »` : "Nouvelle charge"}</h3>
          <div className="form-grid">
            <div className="field"><label htmlFor="ch-lib">Libellé</label><input id="ch-lib" name="libelle" defaultValue={c?.libelle ?? ""} required /></div>
            <div className="field"><label htmlFor="ch-cat">Catégorie</label><select id="ch-cat" name="categorie" defaultValue={c?.categorie ?? "Autres charges"}>{CATEGORIES_CHARGES.map((x) => <option key={x}>{x}</option>)}</select></div>
            <div className="field"><label htmlFor="ch-nat">Nature</label><select id="ch-nat" name="nature" defaultValue={c?.nature ?? "fixe"}><option value="fixe">Fixe (montant)</option><option value="variable">Variable (% du CA HT)</option></select></div>
            <div className="field"><label htmlFor="ch-mt">Montant HT par échéance (€, fixe)</label><input id="ch-mt" name="montant" inputMode="decimal" defaultValue={c ? (c.montantCents / 100).toString().replace(".", ",") : ""} /></div>
            <div className="field"><label htmlFor="ch-pct">% du CA HT (variable)</label><input id="ch-pct" name="pct" inputMode="decimal" defaultValue={c?.pct ? String(c.pct).replace(".", ",") : ""} /></div>
            <div className="field"><label htmlFor="ch-per">Périodicité</label><select id="ch-per" name="periodicite" defaultValue={c?.periodicite ?? "mensuel"}>{Object.entries(PERIODICITES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
            <div className="field"><label htmlFor="ch-deb">Premier mois (échéance)</label><input id="ch-deb" name="moisDebut" type="month" defaultValue={c?.moisDebut ?? ""} /></div>
            <div className="field"><label htmlFor="ch-fin">Dernier mois</label><input id="ch-fin" name="moisFin" type="month" defaultValue={c?.moisFin ?? ""} /></div>
            <div className="field"><label htmlFor="ch-tva">TVA %</label><input id="ch-tva" name="tva" inputMode="decimal" defaultValue={c ? String(c.tvaRate / 100).replace(".", ",") : "0"} /></div>
            <div className="field"><label htmlFor="ch-etab">Établissement</label><select id="ch-etab" name="etablissement" defaultValue={c?.etablissement ?? ""}><option value="">Commune (siège, tous)</option>{etabs.map((e) => <option key={e.code} value={e.code}>{e.code} · {e.name}</option>)}</select></div>
            <div className="field span2"><label htmlFor="ch-note">Remarque</label><input id="ch-note" name="note" defaultValue={c?.note ?? ""} /></div>
          </div>
          <label className="chk"><input type="checkbox" name="actif" defaultChecked={c ? c.actif : true} /><span>Charge active</span></label>
          <div className="row" style={{ gap: ".5rem" }}><button className="btn btn-primary">Enregistrer</button><Link className="btn" href="/app/parametres/previsionnel/charges">Annuler</Link></div>
        </form>
      )}
      {list.length ? (
        <table className="list">
          <thead><tr><th>Catégorie</th><th>Libellé</th><th>Nature</th><th className="num">Montant / taux</th><th>Périodicité</th><th>Période</th><th>Établissement</th><th className="num">Total {annee}</th><th /></tr></thead>
          <tbody>
            {list.map((x) => (
              <tr key={x.id} style={x.actif ? undefined : { opacity: 0.5 }}>
                <td>{x.categorie}</td>
                <td><Link href={`/app/parametres/previsionnel/charges?id=${x.id}`}>{x.libelle}</Link></td>
                <td>{x.nature === "fixe" ? "Fixe" : "Variable"}</td>
                <td className="num">{x.nature === "fixe" ? eur(x.montantCents) : `${x.pct.toLocaleString("fr-FR")} % du CA`}</td>
                <td>{x.nature === "fixe" ? PERIODICITES[x.periodicite]?.label : "—"}</td>
                <td className="muted">{x.moisDebut ?? "…"} → {x.moisFin ?? "…"}</td>
                <td>{x.etablissement ? nom(x.etablissement) : "Commune"}</td>
                <td className="num">{x.nature === "fixe" ? eur(annuel(x)) : "selon CA"}</td>
                <td><form action={supprimerCharge}><input type="hidden" name="id" value={x.id} /><button className="btn btn-sm btn-danger" aria-label={`Supprimer ${x.libelle}`}>×</button></form></td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : <p className="card muted">Aucune charge : ajoute les charges types puis complète les montants, ou crée tes charges une par une.</p>}
      </div>
    </>
  );
}
