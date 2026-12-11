import { requireManager } from "@/lib/auth";
import { modesPaiement, TYPES_MODE } from "@/lib/modes-paiement";
import { ajouterMode, enregistrerModes, supprimerMode } from "./actions";

export default async function ModesPaiement({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { tenant } = await requireManager();
  const sp = await searchParams;
  const s = tenant.settings;
  const modes = modesPaiement(s);
  return (
    <>
      <h1>Modes de paiement</h1>
      {sp.ok && <p className="ok">✅ Enregistré</p>}
      {sp.err && <p className="error">{sp.err}</p>}
      <form className="card row filtres" action={ajouterMode}>
        <input name="label" placeholder="Nouveau mode (ex. Bon d'achat)" aria-label="Libellé" maxLength={40} required />
        <select name="type" aria-label="Type" defaultValue="autre">{Object.entries(TYPES_MODE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <button className="btn btn-primary">Créer</button>
      </form>
      <form action={enregistrerModes} id="modes" />
      <table className="list modes-paiement">
        <thead><tr><th>Code</th><th>Libellé</th><th>Type</th><th>Actif</th><th /></tr></thead>
        <tbody>
          {modes.map((m) => (
            <tr key={m.code} data-code={m.code}>
              <td>{m.code}</td>
              <td><input form="modes" name={`l_${m.code}`} defaultValue={m.label} maxLength={40} aria-label="Libellé" /></td>
              <td>{m.fourni ? TYPES_MODE[m.type] : <select form="modes" name={`t_${m.code}`} defaultValue={m.type} aria-label="Type">{Object.entries(TYPES_MODE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}</td>
              <td><input form="modes" type="checkbox" name={`a_${m.code}`} defaultChecked={s.paymentMethods.includes(m.code)} aria-label="Actif" /></td>
              <td>{!m.fourni && <form action={supprimerMode}><input type="hidden" name="code" value={m.code} /><button className="btn btn-sm" title="Supprimer">✕</button></form>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <button form="modes" className="btn btn-primary" style={{ marginTop: ".4rem" }}>Enregistrer</button>
    </>
  );
}
