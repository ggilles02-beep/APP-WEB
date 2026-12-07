import Link from "next/link";
import { and, asc, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { readFilters } from "@/lib/encaissements";
import { betweenDays } from "@/lib/periode";
import { PeriodFilter } from "@/components/PeriodFilter";
import { MovementForm } from "@/components/MovementForm";
import { DEFAULT_MARKDOWN } from "@/lib/metiers";

/** Mouvements exceptionnels : casse, perte, vol, usage interne, entrée hors commande. */
export default async function Exceptionnels({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { user, tenant } = await requireRight("gestion");
  const sp = await searchParams;
  const f = readFilters({ du: sp.du ?? new Date(Date.now() - 30 * 86400000).toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" }), au: sp.au });
  const m = schema.stockMovements;
  const rows = (
    await db
      .select({ m, product: schema.products.name, user: schema.users.name })
      .from(m)
      .innerJoin(schema.products, eq(schema.products.id, m.productId))
      .leftJoin(schema.users, eq(schema.users.id, m.userId))
      .where(and(eq(m.tenantId, tenant.id), inArray(m.type, ["entree", "sortie"]), betweenDays(m.createdAt, f.from, f.to)))
      .orderBy(desc(m.createdAt))
      .limit(500)
  ).filter((r) => !r.m.note?.startsWith("Réception "));
  const products = await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenant.id), isNotNull(schema.products.stock)), orderBy: asc(schema.products.name) });
  const reasons = tenant.settings.markdownReasons ?? DEFAULT_MARKDOWN;
  const liste = sp.liste === "1";
  return (
    <>
      <h1>{liste ? "Liste des mouvements exceptionnels" : "Mouvements exceptionnels"}</h1>
      <p className="muted" style={{ marginTop: "-.5rem" }}>Casse, perte, vol, usage interne ou entrée hors commande. Les motifs se règlent dans Paramètres › Motifs de démarque. Les réceptions de commandes se font dans <Link href="/app/stock/receptions">Réceptions</Link>.</p>
      {sp.ok && <p className="ok">✅ {sp.ok}</p>}
      {sp.err && <p className="error">{sp.err}</p>}
      {!liste && user.role === "gerant" && (
        <div style={{ marginBottom: "1.5rem" }}>
          <MovementForm reasons={reasons} products={products.map((p) => ({ id: p.id, name: p.name, stock: p.stock }))} back="/app/stock/exceptionnels" types={["sortie", "entree"]} />
        </div>
      )}
      <PeriodFilter base="/app/stock/exceptionnels" from={f.from} to={f.to}>{liste && <input type="hidden" name="liste" value="1" />}</PeriodFilter>
      <table className="list">
        <thead><tr><th>Date</th><th>Article</th><th>Type</th><th className="num">Quantité</th><th className="num">Stock après</th><th>Motif / commentaire</th><th>Par</th></tr></thead>
        <tbody>
          {rows.map(({ m: r, product, user: u }) => (
            <tr key={r.id}>
              <td>{r.createdAt.toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}</td>
              <td><Link href={`/app/stock/article?id=${r.productId}`}>{product}</Link></td>
              <td>{r.type === "sortie" ? <span className="badge" style={{ background: "#fee2e2", color: "#991b1b" }}>Sortie</span> : <span className="badge" style={{ background: "#d1fae5", color: "#047857" }}>Entrée</span>}</td>
              <td className="num">{r.quantity > 0 ? "+" : ""}{r.quantity.toLocaleString("fr-FR")}</td>
              <td className="num">{r.stockAfter?.toLocaleString("fr-FR") ?? "—"}</td>
              <td>{r.note ?? "—"}</td>
              <td>{u ?? "—"}</td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={7} className="muted">Aucun mouvement exceptionnel sur la période.</td></tr>}
        </tbody>
      </table>
    </>
  );
}
