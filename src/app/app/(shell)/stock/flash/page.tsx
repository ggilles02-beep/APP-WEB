import { ZoneAjustee } from "@/components/ZoneAjustee";
import Link from "next/link";
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { stockList } from "@/lib/stock";
import { onOrder } from "@/lib/achats";
import { socNum } from "@/lib/societe";

/** Flash article (stock) : vue rapide du stock, de ce qui est en commande et des ventes récentes. */
export default async function FlashStock({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { tenant } = await requireRight("gestion");
  const { q = "" } = await searchParams;
  const seuil = socNum(tenant.settings, "stock", "seuilAlerte");
  const all = await stockList(tenant.id);
  const rows = q ? all.filter((r) => `${r.name} ${r.sku ?? ""} ${r.category ?? ""}`.toLowerCase().includes(q.toLowerCase())) : all;
  const ordered = await onOrder(tenant.id);
  const since = new Date(Date.now() - 30 * 86400000);
  const ids = rows.map((r) => r.id);
  const sold = ids.length
    ? await db
        .select({ id: schema.saleLines.productId, qty: sql<number>`sum(${schema.saleLines.quantity})::float` })
        .from(schema.saleLines)
        .innerJoin(schema.sales, eq(schema.sales.id, schema.saleLines.saleId))
        .where(and(eq(schema.sales.tenantId, tenant.id), gte(schema.sales.createdAt, since), inArray(schema.saleLines.productId, ids)))
        .groupBy(schema.saleLines.productId)
    : [];
  const soldBy = new Map(sold.map((s) => [s.id, s.qty]));
  return (
    <>
      <h1>Flash article (stock)</h1>
      <form className="card row" style={{ marginBottom: "1.2rem", alignItems: "flex-end" }}>
        <div style={{ flex: 1, minWidth: 220 }}><label htmlFor="q">Article, référence ou catégorie</label><input id="q" name="q" defaultValue={q} placeholder="Rechercher ou scanner…" autoFocus /></div>
        <button className="btn btn-primary">Chercher</button>
      </form>
      <ZoneAjustee>
        <table className="list">
          <thead><tr><th>Article</th><th>Catégorie</th><th className="num">Stock</th><th className="num">En commande</th><th className="num">Stock + commandes</th><th className="num">Vendu (30 j)</th><th className="num">Couverture</th><th className="num">Valeur (achat)</th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const s = r.stock ?? 0;
              const o = ordered.get(r.id) ?? 0;
              const v = soldBy.get(r.id) ?? 0;
              const cover = v > 0 ? Math.round((s / v) * 30) : null;
              return (
                <tr key={r.id}>
                  <td><Link href={`/app/stock/article?id=${r.id}`}>{r.name}</Link>{r.sku && <small className="muted"> · {r.sku}</small>}</td>
                  <td>{r.category ?? "—"}</td>
                  <td className="num" style={{ color: s <= 0 ? "#dc2626" : s <= seuil ? "#d97706" : undefined, fontWeight: 600 }}>{s.toLocaleString("fr-FR")}</td>
                  <td className="num">{o ? o.toLocaleString("fr-FR") : "—"}</td>
                  <td className="num">{(s + o).toLocaleString("fr-FR")}</td>
                  <td className="num">{v ? v.toLocaleString("fr-FR") : "—"}</td>
                  <td className="num">{cover === null ? "—" : `${cover} j`}</td>
                  <td className="num">{r.valueCost != null ? euros(r.valueCost) : "—"}</td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={8} className="muted">Aucun article trouvé.</td></tr>}
          </tbody>
        </table>
      </ZoneAjustee>
      <p className="muted" style={{ fontSize: ".85rem" }}>Couverture : nombre de jours de vente que le stock actuel permet de tenir, au rythme des 30 derniers jours.</p>
    </>
  );
}
