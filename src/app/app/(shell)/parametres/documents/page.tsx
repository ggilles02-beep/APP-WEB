import Link from "next/link";
import { requireManager } from "@/lib/auth";
import { emetteurDe, exemple, modelesDe, natureDoc, NATURES_DOC, reglagesDocs, type NatureDoc } from "@/lib/documents";
import { DocRendu } from "@/components/DocRendu";
import { OngletsModeles } from "./OngletsModeles";
import { actionModele, enregistrerTaxes } from "./actions";
import { taxesNature, ZONES } from "@/lib/taxes-pieces";

export default async function Documents({ searchParams }: { searchParams: Promise<{ nature?: string; ok?: string; taxes?: string }> }) {
  const { tenant } = await requireManager();
  const sp = await searchParams;
  const nature = (natureDoc(sp.nature ?? "")?.key ?? "facture") as NatureDoc;
  const r = reglagesDocs(tenant.settings.company);
  const { emetteur, logoUrl } = emetteurDe(tenant);
  const modeles = modelesDe(r, nature);
  const defaut = r.defauts[nature] ?? modeles[0].id;
  const data = exemple(nature, emetteur);
  const groupes = ["Vente négoce", "Achat", "Stock"] as const;
  const avecPrix = !!natureDoc(nature)?.prix && !["transfert", "transfert_facture"].includes(nature);
  const tx = taxesNature(tenant.settings.company, nature);
  const taux = tenant.settings.vatRates?.length ? tenant.settings.vatRates : [2000, 1000, 550, 210, 0];
  const pc = (t: number) => `${(t / 100).toLocaleString("fr-FR")} %`;
  return (
    <>
      <h1>Modèles d&apos;édition</h1>
      <OngletsModeles actif="documents" />
      {sp.ok && <p className="ok">✅ Modèles mis à jour.</p>}
      {sp.taxes && <p className="ok">✅ Frais et taxes enregistrés.</p>}
      <div className="docm">
        <nav className="docm-natures">
          {groupes.map((g) => (
            <div key={g}>
              <small>{g}</small>
              {NATURES_DOC.filter((n) => n.groupe === g).map((n) => {
                const nb = r.modeles.filter((m) => m.nature === n.key).length;
                return (
                  <Link key={n.key} href={`?nature=${n.key}`} className={n.key === nature ? "active" : ""}>
                    {n.label}{nb > 0 && <em>{nb}</em>}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="docm-liste">
          {modeles.map((m) => (
            <div key={m.id} className={`docm-carte${m.id === defaut ? " defaut" : ""}`}>
              <Link href={`/app/parametres/documents/modele?id=${m.id}&nature=${nature}`} className="docm-vignette" aria-label={`Personnaliser ${m.nom}`}>
                <div className="docm-mini"><DocRendu c={m.config} d={data} logoUrl={logoUrl} apercu /></div>
              </Link>
              <div className="docm-info">
                <b>{m.nom}</b>
                <span className="muted">{m.fourni ? "Modèle fourni" : "Mon modèle"}{m.id === defaut && <span className="badge docm-badge">Par défaut</span>}</span>
              </div>
              <form action={actionModele} className="docm-actions">
                <input type="hidden" name="id" value={m.id} />
                <input type="hidden" name="nature" value={nature} />
                <Link className="btn btn-sm btn-primary" href={`/app/parametres/documents/modele?id=${m.id}&nature=${nature}`}>{m.fourni ? "Personnaliser" : "Modifier"}</Link>
                <button className="btn btn-sm" name="op" value="dupliquer">Dupliquer</button>
                {m.id !== defaut && <button className="btn btn-sm" name="op" value="defaut">Par défaut</button>}
                {!m.fourni && <button className="btn btn-sm btn-danger" name="op" value="supprimer">Supprimer</button>}
              </form>
            </div>
          ))}
          {avecPrix && (
            <form action={enregistrerTaxes} className="card docm-taxes">
              <input type="hidden" name="nature" value={nature} />
              <h3 style={{ margin: "0 0 .4rem" }}>Frais et taxes du pied : {natureDoc(nature)?.label}</h3>
              <table className="list">
                <thead><tr><th>Zone</th><th>Active</th><th>Mode de calcul</th><th>TVA</th><th>Entre dans le prix de revient</th><th>Saisie à la ligne</th></tr></thead>
                <tbody>
                  {ZONES.map(({ cle, label }) => (
                    <tr key={cle}>
                      <td><b>{label}</b></td>
                      <td><input type="checkbox" name={`${cle}_actif`} defaultChecked={tx[cle].actif} aria-label={`${label} active`} /></td>
                      <td><select name={`${cle}_mode`} defaultValue={tx[cle].mode} aria-label={`Mode ${label}`}><option value="montant">Montant fixe</option><option value="pourcent">% du total HT après remise</option></select></td>
                      <td><select name={`${cle}_tva`} defaultValue={String(tx[cle].tva)} aria-label={`TVA ${label}`}>{taux.map((t) => <option key={t} value={t}>TVA {pc(t)}</option>)}<option value="-1">Non soumis à TVA</option></select></td>
                      <td><input type="checkbox" name={`${cle}_revient`} defaultChecked={tx[cle].revient} aria-label={`${label} dans le prix de revient`} /></td>
                      <td>{cle === "eco" ? <input type="checkbox" name="eco_ligne" defaultChecked={!!tx.eco.ligne} aria-label="Éco-participation à la ligne" /> : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="row" style={{ marginTop: ".5rem" }}><button className="btn btn-primary">Enregistrer</button></div>
            </form>
          )}
        </div>
      </div>
    </>
  );
}
