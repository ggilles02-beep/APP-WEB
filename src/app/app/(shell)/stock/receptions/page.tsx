import { FUSEAU } from "@/lib/fuseau";
import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { ORDER_STATUS, ref } from "@/lib/achats";

export default async function Receptions({ searchParams }: { searchParams: Promise<{ ok?: string; etq?: string }> }) {
  const { tenant } = await requireRight("gestion");
  const { ok, etq } = await searchParams;
  const [recs, orders] = await Promise.all([
    db.query.receptions.findMany({ where: eq(schema.receptions.tenantId, tenant.id), orderBy: desc(schema.receptions.number), limit: 200 }),
    db.query.purchaseOrders.findMany({ where: eq(schema.purchaseOrders.tenantId, tenant.id), orderBy: desc(schema.purchaseOrders.number) }),
  ]);
  const waiting = orders.filter((o) => o.status === "envoyee" || o.status === "partielle");
  const num = new Map(orders.map((o) => [o.id, o.number]));
  return (
    <>
      <div className="row">
        <h1>Réceptions</h1>
        <span className="spacer" />
        <Link className="btn" href="/app/stock/receptions/fiche">+ Réception sans commande</Link>
      </div>
      {ok && <p className="ok">✅ {ok}{etq && /^\d+$/.test(etq) && <> · <Link href={`/app/articles/etiquettes?reception=${etq}`}>Imprimer les étiquettes</Link></>}</p>}
      <h2>Commandes à réceptionner</h2>
      <table className="list" style={{ marginBottom: "1.5rem" }}>
        <thead><tr><th>Commande</th><th>Fournisseur</th><th>Livraison prévue</th><th>Statut</th><th /></tr></thead>
        <tbody>
          {waiting.map((o) => (
            <tr key={o.id}>
              <td><Link href={`/app/stock/commandes/fiche?id=${o.id}`}>{ref("C", o.number)}</Link></td>
              <td>{o.supplier}</td>
              <td>{o.expectedDate ? o.expectedDate.split("-").reverse().join("/") : "—"}</td>
              <td><span className="badge" style={{ background: ORDER_STATUS[o.status].bg, color: ORDER_STATUS[o.status].color }}>{ORDER_STATUS[o.status].label}</span></td>
              <td className="num"><Link className="btn btn-primary" href={`/app/stock/receptions/fiche?commande=${o.id}`}>Réceptionner</Link></td>
            </tr>
          ))}
          {!waiting.length && <tr><td colSpan={5} className="muted">Aucune commande envoyée en attente.</td></tr>}
        </tbody>
      </table>
      <h2>Historique des réceptions</h2>
      <table className="list">
        <thead><tr><th>N°</th><th>Date</th><th>Fournisseur</th><th>Commande</th><th>Bon de livraison</th><th className="num">Articles</th><th className="num">Montant HT</th><th>Par</th></tr></thead>
        <tbody>
          {recs.map((r) => (
            <tr key={r.id}>
              <td><a href={`/app/achats/imprimer?doc=reception&id=${r.id}`} target="_blank" rel="noreferrer" title="Imprimer le bon de réception">{ref("R", r.number)}</a></td>
              <td>{r.createdAt.toLocaleString("fr-FR", { timeZone: FUSEAU, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}</td>
              <td>{r.supplier}</td>
              <td>{r.orderId && num.get(r.orderId) ? <Link href={`/app/stock/commandes/fiche?id=${r.orderId}`}>{ref("C", num.get(r.orderId)!)}</Link> : "—"}</td>
              <td>{r.deliveryNote ?? "—"}</td>
              <td className="num">{r.lines.reduce((s, l) => s + l.qty, 0).toLocaleString("fr-FR")}</td>
              <td className="num">{euros(r.lines.reduce((s, l) => s + Math.round(l.qty * (l.unitCostCents ?? 0)), 0))}</td>
              <td>{r.createdBy}</td>
            </tr>
          ))}
          {!recs.length && <tr><td colSpan={8} className="muted">Aucune réception.</td></tr>}
        </tbody>
      </table>
    </>
  );
}
