import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { ORDER_STATUS, ref } from "@/lib/achats";
import { traiterCommandes } from "../actions";

/** Traitements par lot sur les commandes fournisseurs en cours. */
export default async function Traitements({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { tenant, ecrire } = await requireRight("gestion");
  const sp = await searchParams;
  const orders = (await db.query.purchaseOrders.findMany({ where: eq(schema.purchaseOrders.tenantId, tenant.id), orderBy: desc(schema.purchaseOrders.number) }))
    .filter((o) => ["brouillon", "envoyee", "partielle"].includes(o.status));
  return (
    <>
      <h1>Traitements des achats</h1>
      <p className="muted" style={{ marginTop: "-.5rem" }}>Coche les commandes en cours puis choisis le traitement. « Solder » clôt une commande reçue en partie : le reliquat n&apos;est plus attendu. « Réceptionner le reste » fait entrer en stock toutes les quantités encore attendues.</p>
      {sp.ok && <p className="ok">✅ {sp.ok}</p>}
      {sp.err === "vide" && <p className="error">Coche au moins une commande.</p>}
      <form action={traiterCommandes}>
        <table className="list an-liste">
          <thead><tr><th /><th>N°</th><th>Date</th><th>Fournisseur</th><th>Livraison prévue</th><th className="num">Commandé</th><th className="num">Reçu</th><th className="num">Reste HT</th><th>Statut</th></tr></thead>
          <tbody>
            {orders.map((o) => {
              const st = ORDER_STATUS[o.status];
              const q = o.lines.reduce((s, l) => s + l.qty, 0);
              const r = o.lines.reduce((s, l) => s + Math.min(l.received, l.qty), 0);
              const reste = o.lines.reduce((s, l) => s + Math.round(Math.max(0, l.qty - l.received) * (l.unitCostCents ?? 0)), 0);
              return (
                <tr key={o.id}>
                  <td><input type="checkbox" name="id" value={o.id} aria-label={`Choisir ${ref("C", o.number)}`} /></td>
                  <td><Link href={`/app/stock/commandes/fiche?id=${o.id}`}>{ref("C", o.number)}</Link></td>
                  <td>{o.createdAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}</td>
                  <td>{o.supplier}</td>
                  <td>{o.expectedDate ? o.expectedDate.split("-").reverse().join("/") : "—"}</td>
                  <td className="num">{q.toLocaleString("fr-FR")}</td><td className="num">{r.toLocaleString("fr-FR")}</td>
                  <td className="num">{euros(reste)}</td>
                  <td><span className="badge" style={{ background: st.bg, color: st.color }}>{st.label}</span></td>
                </tr>
              );
            })}
            {!orders.length && <tr><td colSpan={9} className="muted">Aucune commande en cours.</td></tr>}
          </tbody>
        </table>
        {orders.length > 0 && ecrire && (
          <div className="card row" style={{ marginTop: "1rem", alignItems: "flex-end" }}>
            <div className="field" style={{ margin: 0 }}>
              <label htmlFor="t-action">Traitement</label>
              <select id="t-action" name="action" defaultValue="envoyer">
                <option value="envoyer">Marquer comme envoyées (brouillons)</option>
                <option value="recevoir">Réceptionner le reste (entrée en stock)</option>
                <option value="solder">Solder (reçues en partie)</option>
                <option value="annuler">Annuler (brouillons et envoyées)</option>
              </select>
            </div>
            <label className="chk"><input type="checkbox" name="majPrixAchat" defaultChecked /><span>À la réception, mettre à jour le prix d&apos;achat des fiches</span></label>
            <button className="btn btn-primary">Appliquer</button>
          </div>
        )}
      </form>
    </>
  );
}
