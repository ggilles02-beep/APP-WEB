import { ZoneAjustee } from "@/components/ZoneAjustee";
import Link from "next/link";
import { and, asc, desc, eq, isNotNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { readFilters } from "@/lib/encaissements";
import { betweenDays } from "@/lib/periode";
import { MOVEMENT_LABELS } from "@/lib/stock";
import { PeriodFilter } from "@/components/PeriodFilter";
import { MovementForm } from "@/components/MovementForm";
import { DEFAULT_MARKDOWN } from "@/lib/metiers";

export default async function MouvementsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { user, tenant, ecrire } = await requireRight("gestion");
  const sp = await searchParams;
  const f = readFilters(sp);
  const type = sp.type ?? "";
  const m = schema.stockMovements;
  const conds = [eq(m.tenantId, tenant.id), betweenDays(m.createdAt, f.from, f.to)];
  if (type) conds.push(eq(m.type, type));
  const rows = await db
    .select({ m, product: schema.products.name, user: schema.users.name })
    .from(m)
    .innerJoin(schema.products, eq(schema.products.id, m.productId))
    .leftJoin(schema.users, eq(schema.users.id, m.userId))
    .where(and(...conds))
    .orderBy(desc(m.createdAt))
    .limit(500);
  const products = await db.query.products.findMany({
    where: and(eq(schema.products.tenantId, tenant.id), isNotNull(schema.products.stock)),
    orderBy: asc(schema.products.name),
  });

  return (
    <>
      <h1>Mouvements de stock</h1>
      {sp.ok && <p className="ok">✅ {sp.ok}</p>}
      {sp.err && <p className="error">{sp.err}</p>}
      {ecrire && (
        <div style={{ marginBottom: "1.5rem" }}>
          <MovementForm reasons={tenant.settings.markdownReasons ?? DEFAULT_MARKDOWN} products={products.map((p) => ({ id: p.id, name: p.name, stock: p.stock }))} back="/app/stock/mouvements" />
        </div>
      )}
      <PeriodFilter base="/app/stock/mouvements" from={f.from} to={f.to}>
        <div>
          <label>Type</label>
          <select name="type" defaultValue={type}>
            <option value="">Tous</option>
            {Object.entries(MOVEMENT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
      </PeriodFilter>
      <ZoneAjustee>
        <table className="list">
          <thead><tr><th>Date</th><th>Article</th><th>Type</th><th className="num">Quantité</th><th className="num">Stock après</th><th>Par</th><th>Commentaire</th></tr></thead>
          <tbody>
            {rows.map(({ m: r, product, user: u }) => (
              <tr key={r.id}>
                <td>{r.createdAt.toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" })}</td>
                <td><Link href={`/app/stock/article?id=${r.productId}`}>{product}</Link></td>
                <td>{MOVEMENT_LABELS[r.type] ?? r.type}</td>
                <td className="num" style={{ color: r.quantity < 0 ? "#dc2626" : "#059669" }}>{r.quantity > 0 ? "+" : ""}{r.quantity.toLocaleString("fr-FR")}</td>
                <td className="num">{r.stockAfter?.toLocaleString("fr-FR")}</td>
                <td>{u}</td>
                <td>{r.saleId ? <Link href={`/app/ventes/${r.saleId}`}>{r.note}</Link> : r.note}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={7} className="muted">Aucun mouvement sur cette période.</td></tr>}
          </tbody>
        </table>
      </ZoneAjustee>
    </>
  );
}
