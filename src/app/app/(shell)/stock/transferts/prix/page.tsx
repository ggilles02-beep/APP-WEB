import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { etablissementsFor } from "@/lib/societe";
import { BASES_PRIX, reglagesTransferts } from "@/lib/transferts";
import { enregistrerPrixTransferts } from "../actions";

/** Prix de transfert (prix de cession) et facturation des transferts : règle par défaut, règles par établissement d'arrivée et par famille. */
export default async function PrixTransferts({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const { tenant, ecrire } = await requireRight("gestion");
  const sp = await searchParams;
  const r = reglagesTransferts(tenant.settings);
  const { etablissements } = etablissementsFor(tenant.settings);
  const familles = await db.query.categories.findMany({ where: eq(schema.categories.tenantId, tenant.id), orderBy: asc(schema.categories.name) });
  const lignes = [...r.regles, ...Array.from({ length: 5 }, () => ({ etab: "", famille: "", base: "" as never, coef: 1, remise: 0 }))];
  const Base = ({ name, v, vide }: { name: string; v: string; vide?: boolean }) => (
    <select name={name} defaultValue={v} disabled={!ecrire} aria-label="Base de prix">{vide && <option value="">—</option>}{Object.entries(BASES_PRIX).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
  );
  return (
    <>
      <h1>Prix et facturation des transferts</h1>
      <p className="muted" style={{ marginTop: "-.5rem" }}>Le prix de cession est calculé à la création de chaque transfert et gardé sur ses lignes (valorisation, analyses, facture). Il reste modifiable ligne par ligne dans la fiche du transfert tant qu&apos;il n&apos;est pas facturé.</p>
      {sp.ok && <p className="ok">✅ Enregistré</p>}
      <form action={enregistrerPrixTransferts} className="card" style={{ maxWidth: 980 }}>
        <fieldset disabled={!ecrire} style={{ border: 0, padding: 0, margin: 0 }}>
          <label className="chk"><input type="checkbox" name="facturation" defaultChecked={r.facturation} /><span>Facturer les transferts<small>Un transfert reçu peut être facturé au dépôt d&apos;arrivée (facture FT00001, FT00002…, imprimée avec le modèle « Facture de transfert » de Paramètres › Documents)</small></span></label>
          <div className="grid2" style={{ marginTop: ".6rem" }}>
            <div className="field"><label htmlFor="tva">TVA sur la facture de transfert</label><select id="tva" name="tva" defaultValue={r.tva}><option value="article">Taux de l&apos;article</option><option value="exoneree">Sans TVA (même entité juridique)</option></select></div>
          </div>
          <h3>Prix par défaut</h3>
          <div className="row" style={{ gap: ".8rem", flexWrap: "wrap", alignItems: "flex-end" }}>
            <div className="field" style={{ margin: 0 }}><label>Base</label><Base name="base" v={r.defaut.base} /></div>
            <div className="field" style={{ margin: 0 }}><label htmlFor="coef">Coefficient</label><input id="coef" name="coef" inputMode="decimal" defaultValue={String(r.defaut.coef).replace(".", ",")} style={{ width: 90 }} /></div>
            <div className="field" style={{ margin: 0 }}><label htmlFor="remise">Remise %</label><input id="remise" name="remise" inputMode="decimal" defaultValue={String(r.defaut.remise).replace(".", ",")} style={{ width: 90 }} /></div>
          </div>
          <h3>Règles particulières</h3>
          <p className="muted">La règle la plus précise l&apos;emporte : établissement d&apos;arrivée et famille, puis famille, puis établissement, puis le prix par défaut. Laisse la base vide pour retirer une règle.</p>
          <div className="grille-scroll">
            <table className="list grille-saisie">
              <thead><tr><th>Établissement d&apos;arrivée</th><th>Famille</th><th>Base</th><th className="num">Coefficient</th><th className="num">Remise %</th></tr></thead>
              <tbody>
                {lignes.map((g, i) => (
                  <tr key={i}>
                    <td><select name="r_etab" defaultValue={g.etab} aria-label="Établissement"><option value="">Tous</option>{etablissements.map((e) => <option key={e.code} value={e.code}>{e.code} · {e.name}</option>)}</select></td>
                    <td><select name="r_famille" defaultValue={g.famille} aria-label="Famille"><option value="">Toutes</option>{familles.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></td>
                    <td><Base name="r_base" v={g.base} vide /></td>
                    <td className="num"><input name="r_coef" inputMode="decimal" defaultValue={String(g.coef).replace(".", ",")} style={{ width: 80, textAlign: "right" }} aria-label="Coefficient" /></td>
                    <td className="num"><input name="r_remise" inputMode="decimal" defaultValue={String(g.remise).replace(".", ",")} style={{ width: 80, textAlign: "right" }} aria-label="Remise" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {ecrire && <button className="btn btn-primary" style={{ marginTop: ".8rem" }}>Enregistrer</button>}
        </fieldset>
      </form>
    </>
  );
}
