import { FUSEAU } from "@/lib/fuseau";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { formatVat, PRODUCT_TYPES } from "@/lib/metiers";
import { MOVEMENT_LABELS } from "@/lib/stock";
import { MovementForm } from "@/components/MovementForm";
import { DEFAULT_MARKDOWN } from "@/lib/metiers";

// « Flash article » : stock, prix, marge, ventes récentes et mouvements d'un article.
export default async function FlashArticle({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { user, tenant, ecrire } = await requireRight("gestion");
  const sp = await searchParams;
  if (!sp.id || !/^[0-9a-f-]{36}$/i.test(sp.id)) notFound();
  const p = await db.query.products.findFirst({
    where: and(eq(schema.products.id, sp.id), eq(schema.products.tenantId, tenant.id)),
  });
  if (!p) notFound();

  const since = new Date(Date.now() - 30 * 86400_000);
  const [sold] = await db
    .select({ qty: sql<number>`coalesce(sum(${schema.saleLines.quantity}),0)::float`, total: sql<number>`coalesce(sum(${schema.saleLines.totalCents}),0)::int` })
    .from(schema.saleLines)
    .innerJoin(schema.sales, eq(schema.sales.id, schema.saleLines.saleId))
    .where(and(eq(schema.saleLines.productId, p.id), gte(schema.sales.createdAt, since)));
  const moves = await db
    .select({ m: schema.stockMovements, user: schema.users.name })
    .from(schema.stockMovements)
    .leftJoin(schema.users, eq(schema.users.id, schema.stockMovements.userId))
    .where(eq(schema.stockMovements.productId, p.id))
    .orderBy(desc(schema.stockMovements.createdAt))
    .limit(50);

  const ht = Math.round(p.priceCents / (1 + p.vatRate / 10000));
  const margin = p.costCents != null ? ht - p.costCents : null;

  return (
    <>
      <div className="row">
        <h1>{p.name}</h1>
        <span className="spacer" />
        {ecrire && <Link className="btn" href={`/app/articles/fiche?id=${p.id}`}>Modifier la fiche</Link>}
        <Link className="btn" href="/app/stock">← Stock</Link>
      </div>
      {sp.ok && <p className="ok">✅ {sp.ok}</p>}
      {sp.err && <p className="error">{sp.err}</p>}
      <div className="stats">
        <div className="card stat"><div className="muted">Stock actuel</div><div className="value">{p.stock == null ? "Non suivi" : p.stock.toLocaleString("fr-FR")}</div></div>
        <div className="card stat"><div className="muted">Prix de vente TTC</div><div className="value">{euros(p.priceCents)}</div><div className="muted">HT {euros(ht)} — TVA {formatVat(p.vatRate)}</div></div>
        <div className="card stat"><div className="muted">Prix d&apos;achat HT</div><div className="value">{p.costCents != null ? euros(p.costCents) : "—"}</div>{margin != null && <div className="muted">Marge {euros(margin)} ({ht ? Math.round((margin / ht) * 100) : 0} %)</div>}</div>
        <div className="card stat"><div className="muted">Vendu sur 30 jours</div><div className="value">{sold.qty.toLocaleString("fr-FR")}</div><div className="muted">{euros(sold.total)}</div></div>
      </div>
      <p className="muted">{PRODUCT_TYPES[p.type as keyof typeof PRODUCT_TYPES]}{p.sku ? ` — Réf. ${p.sku}` : ""}{p.active ? "" : " — masqué en caisse"}</p>

      {ecrire && p.stock != null && (
        <div style={{ marginBottom: "1.5rem" }}>
          <MovementForm reasons={tenant.settings.markdownReasons ?? DEFAULT_MARKDOWN} products={[{ id: p.id, name: p.name, stock: p.stock }]} productId={p.id} back={`/app/stock/article?id=${p.id}`} />
        </div>
      )}

      <h2>Mouvements</h2>
      <table className="list">
        <thead><tr><th>Date</th><th>Type</th><th className="num">Quantité</th><th className="num">Stock après</th><th>Par</th><th>Commentaire</th></tr></thead>
        <tbody>
          {moves.map(({ m, user: u }) => (
            <tr key={m.id}>
              <td>{m.createdAt.toLocaleString("fr-FR", { timeZone: FUSEAU, dateStyle: "short", timeStyle: "short" })}</td>
              <td>{MOVEMENT_LABELS[m.type] ?? m.type}</td>
              <td className="num" style={{ color: m.quantity < 0 ? "#dc2626" : "#059669" }}>{m.quantity > 0 ? "+" : ""}{m.quantity.toLocaleString("fr-FR")}</td>
              <td className="num">{m.stockAfter?.toLocaleString("fr-FR")}</td>
              <td>{u}</td>
              <td>{m.saleId ? <Link href={`/app/ventes/${m.saleId}`}>{m.note}</Link> : m.note}</td>
            </tr>
          ))}
          {!moves.length && <tr><td colSpan={6} className="muted">Aucun mouvement.</td></tr>}
        </tbody>
      </table>
    </>
  );
}
