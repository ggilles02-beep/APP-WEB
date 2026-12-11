import { ChoixEtablissements } from "@/components/ChoixEtablissements";
import type { CriteresTickets } from "@/lib/tickets-filtres";

/** Formulaire des critères de tickets, le même que Consultation des tickets (GYL 11 déc.). */
export function FiltresTickets({ c, clients, caches = {}, sansNumero, extra }: { c: CriteresTickets; clients: boolean; caches?: Record<string, string>; sansNumero?: boolean; extra?: React.ReactNode }) {
  const { per } = c;
  return (
    <form key={JSON.stringify(c.params)} className="card row filtres filtres-1l" style={{ width: "fit-content", flexWrap: "nowrap" }}>
      {Object.entries(caches).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <div className="field"><label htmlFor="du">Du</label><input id="du" name="du" type="date" defaultValue={c.du} style={{ width: "8.4rem" }} /></div>
      <div className="field"><label htmlFor="au">Au</label><input id="au" name="au" type="date" defaultValue={c.au} style={{ width: "8.4rem" }} /></div>
      {per.autres && <ChoixEtablissements options={per.visibles} value={per.choix} />}
      {!per.autres && <div className="field"><label>Établissement</label><b style={{ lineHeight: "26px" }}>{per.visibles[0]?.code} · {per.visibles[0]?.name}</b></div>}
      {c.caisses.length > 1 && (
        <div className="field">
          <select id="caisse" name="caisse" aria-label="Caisse" defaultValue={c.caisse} style={{ width: "7rem" }}>
            <option value="">Toutes les caisses</option>
            {c.caisses.map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}
          </select>
        </div>
      )}
      <div className="field">
        <select id="vendeur" name="vendeur" aria-label="Vendeur" defaultValue={c.vendeur} style={{ width: "7rem" }}>
          <option value="">Tous les vendeurs</option>
          {c.vendeurs.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
        </select>
      </div>
      {clients && <div className="field"><input id="client" name="client" aria-label="Client" defaultValue={c.client} placeholder="Client" style={{ width: "5.5rem" }} /></div>}
      {!sansNumero && <div className="field"><input id="q" name="q" aria-label="Recherche" defaultValue={c.q} placeholder="N° ticket" style={{ width: "5rem" }} /></div>}
      {extra}
      <button className="btn btn-primary">Afficher</button>
    </form>
  );
}
