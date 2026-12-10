import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { knownSuppliers, ref } from "@/lib/achats";
import { bornes } from "@/lib/analyses";
import { TYPES_FF, refPieceFf, type TypeFf } from "@/lib/factures-fournisseurs";

/** Éditions des achats : chaque document s'ouvre prêt à imprimer (ou à enregistrer en PDF). */
export default async function EditionsAchats() {
  const { tenant } = await requireRight("gestion");
  const [orders, suppliers, annonces, receptions, factures] = await Promise.all([
    db.query.purchaseOrders.findMany({ where: eq(schema.purchaseOrders.tenantId, tenant.id), orderBy: desc(schema.purchaseOrders.number), limit: 200, columns: { id: true, number: true, supplier: true, status: true } }),
    knownSuppliers(tenant.id),
    db.query.annonces.findMany({ where: eq(schema.annonces.tenantId, tenant.id), orderBy: desc(schema.annonces.number), limit: 200, columns: { id: true, number: true, supplier: true } }),
    db.query.receptions.findMany({ where: eq(schema.receptions.tenantId, tenant.id), orderBy: desc(schema.receptions.number), limit: 200, columns: { id: true, number: true, supplier: true } }),
    db.query.facturesFournisseurs.findMany({ where: eq(schema.facturesFournisseurs.tenantId, tenant.id), orderBy: desc(schema.facturesFournisseurs.number), limit: 600, columns: { id: true, number: true, supplier: true, type: true } }),
  ]);
  // Une édition par pièce d'achat imprimable (GYL 10 déc.) : commande, annonce, réception, facture, avoirs.
  const piece = (titre: string, doc: string, id: string, liste: { id: string; label: string }[]) => (
    <form key={id} className="card" action="/app/achats/imprimer" target="_blank">
      <h3>{titre}</h3>
      <input type="hidden" name="doc" value={doc} />
      <div className="field"><label htmlFor={id}>Pièce</label>
        <select id={id} name="id" required>{liste.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></div>
      <button className="btn btn-primary" disabled={!liste.length}>Aperçu</button>
    </form>
  );
  const pad = (n: number) => String(n).padStart(5, "0");
  const { from, to } = bornes("mois");
  const four = (id: string) => (
    <div className="field"><label htmlFor={id}>Fournisseur</label><select id={id} name="fournisseur" defaultValue=""><option value="">Tous</option>{suppliers.map((s) => <option key={s}>{s}</option>)}</select></div>
  );
  return (
    <>
      <h1>Éditions des achats</h1>
      <div className="ach-editions">
        {piece("Bon de commande", "commande", "e-cde", orders.filter((o) => o.status !== "annulee").map((o) => ({ id: o.id, label: `${ref("C", o.number)} — ${o.supplier}` })))}
        {piece("Annonce de livraison", "annonce", "e-al", annonces.map((a) => ({ id: a.id, label: `AL${pad(a.number)} — ${a.supplier}` })))}
        {piece("Bon de réception", "reception", "e-rec", receptions.map((r) => ({ id: r.id, label: `R${pad(r.number)} — ${r.supplier}` })))}
        {(Object.keys(TYPES_FF) as TypeFf[]).map((t) => piece(TYPES_FF[t].label, "facture", `e-${t}`, factures.filter((f) => f.type === t).map((f) => ({ id: f.id, label: `${refPieceFf(t, f.number)} — ${f.supplier}` }))))}
        <form className="card" action="/app/articles/etiquettes">
          <h3>Étiquettes d&apos;une réception</h3>
          <input type="hidden" name="depuis" value="achat" />
          <div className="field"><label htmlFor="e-etq">Réception</label>
            <select id="e-etq" name="reception" required>{receptions.map((r) => <option key={r.id} value={r.number}>R{pad(r.number)} — {r.supplier}</option>)}</select></div>
          <button className="btn btn-primary" disabled={!receptions.length}>Étiquettes</button>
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
