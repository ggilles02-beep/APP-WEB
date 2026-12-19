import { requireManager } from "@/lib/auth";
import { modesPaiement, TYPES_MODE } from "@/lib/modes-paiement";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import { devisesActives } from "@/lib/devises";
import { chargerListeType, ajouterMode, enregistrerModes, supprimerMode } from "./actions";

export default async function ModesPaiement({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { tenant } = await requireManager();
  const sp = await searchParams;
  const s = tenant.settings;
  const modes = modesPaiement(s);
  const devises = devisesActives(s);
  return (
    <>
      <h1>Modes de paiement</h1>
      {sp.ok && <p className="ok">✅ Enregistré</p>}
      {sp.err && <p className="error">{sp.err}</p>}
      <form className="card row filtres" action={ajouterMode}>
        <input name="label" placeholder="Nouveau mode (ex. Bon d'achat)" aria-label="Libellé" maxLength={40} required />
        <input name="abrev" placeholder="Code" aria-label="Code (3 lettres)" maxLength={3} pattern="[A-Za-z]{3}" title="3 lettres" style={{ width: "4.5rem", textTransform: "uppercase" }} />
        <select name="type" aria-label="Type" defaultValue="autre">{Object.entries(TYPES_MODE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <button className="btn btn-primary">Créer</button>
        <button className="btn" formAction={chargerListeType} formNoValidate title="Ajoute les modes de la liste type qui n'existent pas encore">Charger la liste type</button>
        <button className="btn btn-primary" form="modes" formAction={enregistrerModes}>Enregistrer</button>
      </form>
      <form action={enregistrerModes} id="modes" />
      <ZoneAjustee reserve={16}><table className="list modes-paiement">
        <thead><tr><th>Code</th><th>Libellé</th><th>Devise</th><th>Type</th><th>Remis au coffre</th><th>Utilisable en caisse</th><th /></tr></thead>
        <tbody>
          {modes.map((m) => (
            <tr key={m.code} data-code={m.code}>
              <td><input form="modes" name={`c_${m.code}`} defaultValue={m.abrev} maxLength={3} pattern="[A-Za-z]{3}" title="3 lettres" aria-label="Code (3 lettres)" style={{ width: "4.5rem", textTransform: "uppercase" }} /></td>
              <td><input form="modes" name={`l_${m.code}`} defaultValue={m.label} maxLength={40} aria-label="Libellé" /></td>
              <td><select form="modes" name={`d_${m.code}`} defaultValue={m.devise} aria-label="Devise">{[...devises, ...(devises.some(([c]) => c === m.devise) ? [] : [[m.devise!, m.devise!] as [string, string]])].map(([c]) => <option key={c} value={c}>{c}</option>)}</select></td>
              <td>{m.fourni ? TYPES_MODE[m.type] : <select form="modes" name={`t_${m.code}`} defaultValue={m.type} aria-label="Type">{Object.entries(TYPES_MODE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}</td>
              <td><input form="modes" type="checkbox" name={`k_${m.code}`} defaultChecked={!!m.coffre} aria-label="Remis au coffre" /></td>
              <td><input form="modes" type="checkbox" name={`a_${m.code}`} defaultChecked={s.paymentMethods.includes(m.code)} aria-label="Actif" /></td>
              <td>{!m.fourni && <form action={supprimerMode}><input type="hidden" name="code" value={m.code} /><button className="btn btn-sm" title="Supprimer">✕</button></form>}</td>
            </tr>
          ))}
        </tbody>
      </table></ZoneAjustee>
    </>
  );
}
