import { requireManager } from "@/lib/auth";
import { saveEtablissement } from "../actions";

export default async function Etablissement({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const { tenant } = await requireManager();
  const { ok } = await searchParams;
  const s = tenant.settings.shop ?? {};
  return (
    <>
      <h1>Établissement</h1>
      {ok && <p className="ok">✅ Enregistré</p>}
      <form action={saveEtablissement} className="card" style={{ maxWidth: 760 }}>
        <p className="muted">Ces informations apparaissent en haut des tickets (mentions obligatoires : raison sociale, adresse, SIRET, n° de TVA).</p>
        <div className="grid2">
          <div className="field"><label>Nom commercial (enseigne)</label><input name="name" defaultValue={tenant.name} required /></div>
          <div className="field"><label>Raison sociale</label><input name="legalName" defaultValue={s.legalName} /></div>
          <div className="field" style={{ gridColumn: "1 / -1" }}><label>Adresse</label><input name="address" defaultValue={s.address} /></div>
          <div className="field"><label>Code postal</label><input name="zip" defaultValue={s.zip} /></div>
          <div className="field"><label>Ville</label><input name="city" defaultValue={s.city} /></div>
          <div className="field"><label>Téléphone</label><input name="phone" defaultValue={s.phone} /></div>
          <div className="field"><label>SIRET</label><input name="siret" defaultValue={s.siret} /></div>
          <div className="field"><label>N° de TVA intracommunautaire</label><input name="vatNumber" defaultValue={s.vatNumber} /></div>
        </div>
        <button className="btn btn-primary">Enregistrer</button>
      </form>
    </>
  );
}
