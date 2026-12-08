import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { knownSuppliers, ref } from "@/lib/achats";
import { bornes } from "@/lib/analyses";

/** Éditions des achats : chaque document s'ouvre prêt à imprimer (ou à enregistrer en PDF). */
export default async function EditionsAchats() {
  const { tenant } = await requireRight("gestion");
  const [orders, suppliers] = await Promise.all([
    db.query.purchaseOrders.findMany({ where: eq(schema.purchaseOrders.tenantId, tenant.id), orderBy: desc(schema.purchaseOrders.number), limit: 200, columns: { id: true, number: true, supplier: true, status: true } }),
    knownSuppliers(tenant.id),
  ]);
  const { from, to } = bornes("mois");
  const four = (id: string) => (
    <div className="field"><label htmlFor={id}>Fournisseur</label><select id={id} name="fournisseur" defaultValue=""><option value="">Tous</option>{suppliers.map((s) => <option key={s}>{s}</option>)}</select></div>
  );
  return (
    <>
      <h1>Éditions des achats</h1>
      <p className="muted" style={{ marginTop: "-.5rem" }}>Le document s&apos;ouvre dans un nouvel onglet, prêt à imprimer ou à enregistrer en PDF.</p>
      <div className="ach-editions">
        <form className="card" action="/app/achats/imprimer" target="_blank">
          <h3>Bon de commande</h3>
          <input type="hidden" name="doc" value="commande" />
          <div className="field"><label htmlFor="e-cde">Commande</label>
            <select id="e-cde" name="id" required>{orders.filter((o) => o.status !== "annulee").map((o) => <option key={o.id} value={o.id}>{ref("C", o.number)} — {o.supplier}</option>)}</select></div>
          <button className="btn btn-primary" disabled={!orders.length}>Imprimer</button>
        </form>
        <form className="card" action="/app/achats/imprimer" target="_blank">
          <h3>Journal des achats</h3>
          <input type="hidden" name="doc" value="journal" />
          <div className="form-grid"><div className="field"><label htmlFor="e-du">Du</label><input id="e-du" type="date" name="du" defaultValue={from} /></div><div className="field"><label htmlFor="e-au">Au</label><input id="e-au" type="date" name="au" defaultValue={to} /></div></div>
          {four("e-four1")}
          <button className="btn btn-primary">Imprimer</button>
        </form>
        <form className="card" action="/app/achats/imprimer" target="_blank">
          <h3>Commandes en attente (reliquats)</h3>
          <input type="hidden" name="doc" value="reliquats" />
          {four("e-four2")}
          <button className="btn btn-primary">Imprimer</button>
        </form>
      </div>
    </>
  );
}
