import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { knownSuppliers, productsForLines, ref } from "@/lib/achats";
import { dimOptions } from "@/lib/dimfiltre";
import { LinesEditor } from "@/components/LinesEditor";
import { receptionner } from "../../achats-actions";

export default async function FicheReception({ searchParams }: { searchParams: Promise<{ commande?: string; err?: string }> }) {
  const { tenant } = await requireManager();
  const sp = await searchParams;
  const o = sp.commande ? await db.query.purchaseOrders.findFirst({ where: and(eq(schema.purchaseOrders.id, sp.commande), eq(schema.purchaseOrders.tenantId, tenant.id)) }) : undefined;
  const [products, suppliers] = await Promise.all([productsForLines(tenant.id), knownSuppliers(tenant.id)]);
  const remaining = (o?.lines ?? []).map((l) => ({ productId: l.productId, qty: Math.max(0, Math.round((l.qty - l.received) * 1000) / 1000), costCents: l.unitCostCents, info: `${l.qty}` }));
  return (
    <>
      <h1>{o ? `Réception de la commande ${ref("C", o.number)}` : "Réception sans commande"}</h1>
      {sp.err === "fournisseur" && <p className="error">Indique le fournisseur.</p>}
      {sp.err === "vide" && <p className="error">Aucune quantité reçue : indique au moins une ligne.</p>}
      <form action={receptionner} className="card">
        <input type="hidden" name="orderId" value={o?.id ?? ""} />
        <div className="grid2">
          <div className="field">
            <label htmlFor="supplier">Fournisseur</label>
            {o ? <input id="supplier" value={o.supplier} disabled /> : <><input id="supplier" name="supplier" list="suppliers" required /><datalist id="suppliers">{suppliers.map((s) => <option key={s} value={s} />)}</datalist></>}
          </div>
          <div className="field"><label htmlFor="deliveryNote">N° du bon de livraison</label><input id="deliveryNote" name="deliveryNote" /></div>
        </div>
        <h3>{o ? "Quantités reçues (le reste à recevoir est proposé)" : "Articles reçus"}</h3>
        <LinesEditor dimOpts={dimOptions(tenant.settings, tenant.metier)} products={products} initial={o ? remaining : []} readOnly={Boolean(o)} qtyLabel="Reçu" infoLabel={o ? "Commandé" : undefined} />
        <label className="chk" style={{ marginTop: ".8rem" }}><input type="checkbox" name="majPrixAchat" defaultChecked /><span>Mettre à jour le prix d&apos;achat des articles<small>Le prix saisi devient le prix d&apos;achat de la fiche article (valorisation du stock).</small></span></label>
        <div className="soc-actions" style={{ marginTop: "1rem" }}><button className="btn btn-primary">Valider la réception</button></div>
        <p className="muted" style={{ fontSize: ".85rem" }}>La validation entre les quantités en stock (mouvements « Entrée ») et ne peut pas être annulée : en cas d&apos;erreur, fais un mouvement exceptionnel.</p>
      </form>
    </>
  );
}
