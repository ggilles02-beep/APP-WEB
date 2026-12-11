import { requireManager } from "@/lib/auth";
import { modesPaiement, operationsCaisse } from "@/lib/modes-paiement";
import { ajouterOperation, enregistrerOperations, supprimerOperation } from "../modes-paiement/actions";

export default async function OperationsCaisse({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { tenant } = await requireManager();
  const sp = await searchParams;
  const modes = modesPaiement(tenant.settings);
  const ops = operationsCaisse(tenant.settings);
  const Modes = ({ name, v, form }: { name: string; v?: string; form?: string }) => (
    <select name={name} form={form} defaultValue={v ?? "especes"} aria-label="Mode de paiement lié">{modes.map((m) => <option key={m.code} value={m.code}>{m.label}</option>)}</select>
  );
  const Sens = ({ name, v, form }: { name: string; v?: string; form?: string }) => (
    <select name={name} form={form} defaultValue={v ?? "entree"} aria-label="Sens"><option value="entree">Entrée</option><option value="sortie">Sortie</option></select>
  );
  return (
    <>
      <h1>Opérations de caisse</h1>
      {sp.ok && <p className="ok">✅ Enregistré</p>}
      {sp.err && <p className="error">{sp.err}</p>}
      <form className="card row filtres" action={ajouterOperation}>
        <input name="n_label" placeholder="Nouvelle opération (ex. Vente bon d'achat)" aria-label="Libellé" maxLength={40} required />
        <Sens name="n_sens" />
        <Modes name="n_mode" />
        <label className="chk"><input type="checkbox" name="n_libre" /><span>Règlement au choix</span></label>
        <label className="chk"><input type="checkbox" name="n_comm" /><span>Commentaire obligatoire</span></label>
        <button className="btn btn-primary">Créer</button>
      </form>
      <form action={enregistrerOperations} id="ops" />
      <table className="list operations-caisse">
        <thead><tr><th>Libellé</th><th>Sens</th><th>Mode de paiement lié</th><th>Règlement au choix</th><th>Commentaire obligatoire</th><th>Active</th><th /></tr></thead>
        <tbody>
          {ops.map((o) => (
            <tr key={o.code} data-code={o.code}>
              <td><input form="ops" name={`${o.code}_label`} defaultValue={o.label} maxLength={40} aria-label="Libellé" /></td>
              <td><Sens form="ops" name={`${o.code}_sens`} v={o.sens} /></td>
              <td><Modes form="ops" name={`${o.code}_mode`} v={o.mode} /></td>
              <td><input form="ops" type="checkbox" name={`${o.code}_libre`} defaultChecked={o.reglementLibre} aria-label="Règlement au choix" /></td>
              <td><input form="ops" type="checkbox" name={`${o.code}_comm`} defaultChecked={o.commentaire} aria-label="Commentaire obligatoire" /></td>
              <td><input form="ops" type="checkbox" name={`${o.code}_actif`} defaultChecked={o.actif} aria-label="Active" /></td>
              <td><form action={supprimerOperation}><input type="hidden" name="code" value={o.code} /><button className="btn btn-sm" title="Supprimer">✕</button></form></td>
            </tr>
          ))}
          {!ops.length && <tr><td colSpan={7} className="muted">Aucune opération.</td></tr>}
        </tbody>
      </table>
      {ops.length > 0 && <button form="ops" className="btn btn-primary" style={{ marginTop: ".4rem" }}>Enregistrer</button>}
    </>
  );
}
