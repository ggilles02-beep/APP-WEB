import { ZoneAjustee } from "@/components/ZoneAjustee";
import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { ORDER_STATUS, ref } from "@/lib/achats";

export default async function Commandes({ searchParams }: { searchParams: Promise<{ statut?: string }> }) {
  const { tenant } = await requireRight("gestion");
  const { statut } = await searchParams;
  const all = await db.query.purchaseOrders.findMany({ where: eq(schema.purchaseOrders.tenantId, tenant.id), orderBy: desc(schema.purchaseOrders.number) });
  const rows = statut ? all.filter((o) => o.status === statut) : all;
  return (
    <>
      <div className="row">
        <h1>Commandes fournisseurs</h1>
        <span className="spacer" />
        <Link className="btn btn-primary" href="/app/stock/commandes/fiche">+ Nouvelle commande</Link>
      </div>
      <div className="chips">
        <Link className={`chip ${!statut ? "on" : ""}`} href="/app/stock/commandes">Toutes ({all.length})</Link>
        {Object.entries(ORDER_STATUS).map(([k, v]) => (
          <Link key={k} className={`chip ${statut === k ? "on" : ""}`} href={`/app/stock/commandes?statut=${k}`}>{v.label} ({all.filter((o) => o.status === k).length})</Link>
        ))}
      </div>
      <ZoneAjustee>
        <table className="list">
          <thead><tr><th>N°</th><th>Date</th><th>Fournisseur</th><th>Livraison prévue</th><th className="num">Articles</th><th className="num">Montant HT</th><th>Réception</th><th>Statut</th></tr></thead>
          <tbody>
            {rows.map((o) => {
              const st = ORDER_STATUS[o.status] ?? ORDER_STATUS.brouillon;
              const qty = o.lines.reduce((s, l) => s + l.qty, 0);
              const rec = o.lines.reduce((s, l) => s + Math.min(l.received, l.qty), 0);
              return (
                <tr key={o.id}>
                  <td><Link href={`/app/stock/commandes/fiche?id=${o.id}`}>{ref("C", o.number)}</Link></td>
                  <td>{o.createdAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}</td>
                  <td>{o.supplier}</td>
                  <td>{o.expectedDate ? o.expectedDate.split("-").reverse().join("/") : "—"}</td>
                  <td className="num">{o.lines.length}</td>
                  <td className="num">{euros(o.lines.reduce((s, l) => s + Math.round(l.qty * (l.unitCostCents ?? 0)), 0))}</td>
                  <td>{qty ? `${Math.round((rec / qty) * 100)} %` : "—"}</td>
                  <td><span className="badge" style={{ background: st.bg, color: st.color }}>{st.label}</span></td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={8} className="muted">Aucune commande.</td></tr>}
          </tbody>
        </table>
      </ZoneAjustee>
    </>
  );
}
