import { requireManager } from "@/lib/auth";
import { PrevOnglets } from "@/components/PrevOnglets";
import Link from "next/link";
import { CATEGORIES_CHARGES, SCENARIOS, configPrev, eur, scenariosDe, scenariosPerso } from "@/lib/previsionnel";
import { dupliquerScenario, enregistrerReglagesPrev, enregistrerScenario, supprimerScenario } from "../actions";

/** Réglages du Prévisionnel : scénarios, seuil d'alerte, trésorerie de départ, TVA moyennes, délais, couverture du réassort. */
export default async function ReglagesPrev({ searchParams }: { searchParams: Promise<{ ok?: string; edit?: string; nouveau?: string; err?: string }> }) {
  const { tenant } = await requireManager();
  const { ok, edit, nouveau, err } = await searchParams;
  const perso = scenariosPerso(tenant.settings);
  const tous = scenariosDe(tenant.settings);
  const nom = (k: string) => tous.find((x) => x.key === k)?.label ?? k;
  const enCours = perso.find((x) => x.key === edit);
  const fiche = enCours || nouveau;
  const c = configPrev(tenant.settings);
  const champ = (id: string, label: string, v: string | number, aide: string) => (
    <div className="field"><label htmlFor={id}>{label}</label><input id={id} name={id} defaultValue={String(v).replace(".", ",")} inputMode="decimal" /><small className="muted">{aide}</small></div>
  );
  return (
    <>
      <h1>Prévisionnel : réglages</h1>
      <PrevOnglets zone="parametres" actif="reglages" />
      {ok && <p className="ok">✅ {ok === "1" ? "Réglages enregistrés." : ok}</p>}
      {err === "nom" && <p className="error">Donne un nom au scénario.</p>}
      <form action={enregistrerReglagesPrev} className="card">
        <h3 style={{ marginTop: 0 }}>Scénarios et alertes</h3>
        <div className="form-grid">
          {champ("coefPrudent", "Scénario prudent (% vs réaliste)", c.coefPrudent, "Ex. −10 : 10 % sous le réaliste")}
          {champ("coefOptimiste", "Scénario optimiste (% vs réaliste)", c.coefOptimiste, "Ex. 10 : 10 % au-dessus")}
          {champ("seuilAlerte", "Seuil d'alerte (%)", c.seuilAlerte, "Écart objectif / réalisé qui déclenche une alerte")}
        </div>
        <h3>Trésorerie</h3>
        <div className="form-grid">
          {champ("tresoInitiale", "Trésorerie au 1er janvier (€)", c.tresoInitialeCents / 100, "Solde des comptes en début d'année")}
          {champ("tvaVentes", "TVA moyenne des ventes (%)", c.tvaVentes / 100, "Pour passer le CA prévu en TTC")}
          {champ("tvaAchats", "TVA moyenne des achats (%)", c.tvaAchats / 100, "Pour les achats prévus et la TVA déductible")}
          {champ("delaiFournisseurs", "Délai de paiement fournisseurs (jours)", c.delaiFournisseurs, "Décale le paiement des achats")}
          {champ("delaiClientsNegoce", "Délai de paiement clients négoce (jours)", c.delaiClientsNegoce, "Échéance par défaut des factures")}
        </div>
        <h3>Réassort</h3>
        <div className="form-grid">
          {champ("couverture", "Couverture visée (jours de vente)", c.couverture, "Stock à avoir pour couvrir les ventes prévues")}
        </div>
        <div className="soc-actions" style={{ marginTop: "1rem" }}><button className="btn btn-primary">Enregistrer</button></div>
      </form>
      <h2 id="scenarios" style={{ marginTop: "1.4rem" }}>Scénarios</h2>
      <p className="muted">Les trois scénarios de base (prudent, réaliste, optimiste) sont toujours là. Crée tes propres scénarios (ex. « Nouveau magasin », « Hausse des loyers ») : chacun part d&apos;un scénario de base, avec ses hypothèses sur le CA, les achats et les charges. Tu peux aussi saisir ses propres objectifs dans l&apos;onglet Objectifs. Compare-les côte à côte dans <Link href="/app/statistiques/previsionnel/scenarios">Statistics › Scénarios</Link>.</p>
      <table className="list">
        <thead><tr><th>Scénario</th><th>Base</th><th className="num">CA</th><th className="num">Achats</th><th className="num">Charges fixes</th><th>Catégorie ajustée</th><th>Charge en plus</th><th /></tr></thead>
        <tbody>
          {SCENARIOS.map((x) => (
            <tr key={x.key}><td><b>{x.label}</b> <span className="muted">(de base)</span></td><td>{x.key === "realiste" ? "—" : "Réaliste"}</td><td className="num">{x.key === "prudent" ? `${c.coefPrudent} %` : x.key === "optimiste" ? `+${c.coefOptimiste} %` : "—"}</td><td className="num">idem</td><td className="num">—</td><td>—</td><td>—</td>
              <td><form action={dupliquerScenario}><input type="hidden" name="key" value={x.key} /><button className="btn btn-sm">Dupliquer</button></form></td></tr>
          ))}
          {perso.map((x) => (
            <tr key={x.key}>
              <td><Link href={`/app/parametres/previsionnel/reglages?edit=${x.key}#scenarios`}><b>{x.label}</b></Link>{x.note && <div className="muted" style={{ fontSize: ".8rem" }}>{x.note}</div>}</td>
              <td>{nom(x.base)}</td>
              <td className="num">{x.coefCa > 0 ? "+" : ""}{x.coefCa} %</td><td className="num">{x.coefAchats > 0 ? "+" : ""}{x.coefAchats} %</td><td className="num">{x.coefCharges > 0 ? "+" : ""}{x.coefCharges} %</td>
              <td>{x.categorie ? `${x.categorie} ${x.coefCategorie > 0 ? "+" : ""}${x.coefCategorie} %` : "—"}</td>
              <td>{x.suppCents ? `${x.suppLibelle || "Charge"} : ${eur(x.suppCents)}/mois${x.suppDebut ? ` dès ${x.suppDebut}` : ""}` : "—"}</td>
              <td className="row" style={{ gap: ".3rem", flexWrap: "nowrap" }}>
                <Link className="btn btn-sm" href={`/app/parametres/previsionnel?scenario=${x.key}`}>Objectifs</Link>
                <form action={dupliquerScenario}><input type="hidden" name="key" value={x.key} /><button className="btn btn-sm">Dupliquer</button></form>
                <form action={supprimerScenario}><input type="hidden" name="key" value={x.key} /><button className="btn btn-sm btn-danger" aria-label={`Supprimer ${x.label}`}>×</button></form>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!fiche && <p style={{ marginTop: ".6rem" }}><Link className="btn btn-primary" href="/app/parametres/previsionnel/reglages?nouveau=1#scenarios">+ Nouveau scénario</Link></p>}
      {fiche && (
        <form action={enregistrerScenario} className="card" style={{ marginTop: ".8rem" }}>
          <input type="hidden" name="key" value={enCours?.key ?? ""} />
          <h3 style={{ marginTop: 0 }}>{enCours ? `Scénario « ${enCours.label} »` : "Nouveau scénario"}</h3>
          <div className="form-grid">
            <div className="field"><label htmlFor="sc-nom">Nom</label><input id="sc-nom" name="label" defaultValue={enCours?.label ?? ""} placeholder="Ex. Nouveau magasin" required /></div>
            <div className="field"><label htmlFor="sc-base">Part du scénario</label><select id="sc-base" name="base" defaultValue={enCours?.base ?? "realiste"}>{tous.filter((x) => x.key !== enCours?.key).map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</select></div>
            <div className="field"><label htmlFor="sc-note">Description</label><input id="sc-note" name="note" defaultValue={enCours?.note ?? ""} /></div>
            <div className="field"><label htmlFor="sc-ca">CA et marge (%)</label><input id="sc-ca" name="coefCa" inputMode="decimal" defaultValue={enCours?.coefCa ?? 0} /></div>
            <div className="field"><label htmlFor="sc-ach">Achats (%)</label><input id="sc-ach" name="coefAchats" inputMode="decimal" defaultValue={enCours?.coefAchats ?? 0} /></div>
            <div className="field"><label htmlFor="sc-ch">Toutes les charges fixes (%)</label><input id="sc-ch" name="coefCharges" inputMode="decimal" defaultValue={enCours?.coefCharges ?? 0} /></div>
            <div className="field"><label htmlFor="sc-cat">Catégorie de charges ajustée</label><select id="sc-cat" name="categorie" defaultValue={enCours?.categorie ?? ""}><option value="">— Aucune —</option>{CATEGORIES_CHARGES.map((x) => <option key={x}>{x}</option>)}</select></div>
            <div className="field"><label htmlFor="sc-catp">Variation de cette catégorie (%)</label><input id="sc-catp" name="coefCategorie" inputMode="decimal" defaultValue={enCours?.coefCategorie ?? 0} /></div>
            <div className="field" />
            <div className="field"><label htmlFor="sc-sl">Charge en plus : libellé</label><input id="sc-sl" name="suppLibelle" defaultValue={enCours?.suppLibelle ?? ""} placeholder="Ex. Loyer du nouveau magasin" /></div>
            <div className="field"><label htmlFor="sc-sm">Montant HT par mois (€)</label><input id="sc-sm" name="supp" inputMode="decimal" defaultValue={enCours?.suppCents ? enCours.suppCents / 100 : ""} /></div>
            <div className="field"><label htmlFor="sc-sd">À partir de</label><input id="sc-sd" name="suppDebut" type="month" defaultValue={enCours?.suppDebut ?? ""} /></div>
            <div className="field"><label htmlFor="sc-sc">Catégorie de la charge en plus</label><select id="sc-sc" name="suppCategorie" defaultValue={enCours?.suppCategorie ?? "Autres charges"}>{CATEGORIES_CHARGES.map((x) => <option key={x}>{x}</option>)}</select></div>
          </div>
          <div className="row" style={{ gap: ".5rem" }}><button className="btn btn-primary">Enregistrer le scénario</button><Link className="btn" href="/app/parametres/previsionnel/reglages#scenarios">Fermer</Link></div>
        </form>
      )}
    </>
  );
}
