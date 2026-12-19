import { ChoixEtablissements } from "@/components/ChoixEtablissements";
import { codesEtab } from "@/lib/stock-etab";
import { etablissementsFor } from "@/lib/societe";
import Link from "next/link";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { socNum } from "@/lib/societe";
import { euros } from "@/lib/money";
import { MOVEMENT_LABELS, stockList } from "@/lib/stock";

export default async function StockTableau({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant } = await requireRight("gestion");
  const sp = await searchParams;
  const etab = codesEtab(sp.etab, tenant.settings);
  const LOW_STOCK = socNum(tenant.settings, "stock", "seuilAlerte");
  const MAX_STOCK = socNum(tenant.settings, "stock", "seuilMaxi");
  const rows = await stockList(tenant.id, { etab, settings: tenant.settings });
  const rupture = rows.filter((r) => (r.stock ?? 0) <= 0);
  const faible = rows.filter((r) => (r.stock ?? 0) > 0 && (r.stock ?? 0) <= LOW_STOCK);
  const maxiDe = (r: (typeof rows)[number]) => { const o = (r.profile ?? {}) as Record<string, unknown>; return typeof o.seuilMaxi === "number" ? o.seuilMaxi : MAX_STOCK; };
  const surstock = rows.filter((r) => maxiDe(r) > 0 && (r.stock ?? 0) > maxiDe(r));
  const value = rows.reduce((a, r) => a + (r.valueCost ?? 0), 0);

  const since = new Date(Date.now() - 30 * 86400_000);
  const m = schema.stockMovements;
  const byType = await db
    .select({ type: m.type, qty: sql<number>`sum(${m.quantity})::float`, n: sql<number>`count(*)::int` })
    .from(m)
    .where(and(eq(m.tenantId, tenant.id), gte(m.createdAt, since)))
    .groupBy(m.type);
  const recent = await db
    .select({ m, product: schema.products.name })
    .from(m)
    .innerJoin(schema.products, eq(schema.products.id, m.productId))
    .where(eq(m.tenantId, tenant.id))
    .orderBy(desc(m.createdAt))
    .limit(8);

  return (
    <>
      <h1>Tableau de bord du stock</h1>
      {etablissementsFor(tenant.settings).etablissements.length > 1 && <form data-filtres className="card row filtres" method="get"><ChoixEtablissements options={etablissementsFor(tenant.settings).etablissements} value={etab} /></form>}
      <div className="stats">
        <div className="card stat"><div className="muted">Articles suivis</div><div className="value">{rows.length}</div></div>
        <div className="card stat"><div className="muted">En rupture</div><div className="value" style={{ color: rupture.length ? "#dc2626" : undefined }}>{rupture.length}</div></div>
        <div className="card stat"><div className="muted">Stock faible (≤ {LOW_STOCK})</div><div className="value" style={{ color: faible.length ? "#d97706" : undefined }}>{faible.length}</div></div>
        {rows.some((r) => maxiDe(r) > 0) && <div className="card stat"><div className="muted">Surstock (&gt; seuil maxi)</div><div className="value" style={{ color: surstock.length ? "#2563eb" : undefined }}>{surstock.length}</div></div>}
        <div className="card stat"><div className="muted">Valeur du stock (achat HT)</div><div className="value">{euros(value)}</div></div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: "1rem", alignItems: "start" }}>
        <div>
          <h2>À réapprovisionner</h2>
          <ZoneAjustee>
          <table className="list">
            <thead><tr><th>Article</th><th className="num">Stock</th></tr></thead>
            <tbody>
              {[...rupture, ...faible].slice(0, 15).map((r) => (
                <tr key={r.id}>
                  <td><Link href={`/app/stock/article?id=${r.id}`}>{r.name}</Link></td>
                  <td className="num" style={{ color: (r.stock ?? 0) <= 0 ? "#dc2626" : "#d97706" }}><b>{(r.stock ?? 0).toLocaleString("fr-FR")}</b></td>
                </tr>
              ))}
              {!rupture.length && !faible.length && <tr><td colSpan={2} className="muted">Rien à signaler 👍</td></tr>}
            </tbody>
          </table>
          </ZoneAjustee>
        </div>
        <div>
          <h2>Mouvements sur 30 jours</h2>
          <ZoneAjustee>
          <table className="list">
            <thead><tr><th>Type</th><th className="num">Nombre</th><th className="num">Quantité</th></tr></thead>
            <tbody>
              {byType.map((t) => (
                <tr key={t.type}><td>{MOVEMENT_LABELS[t.type] ?? t.type}</td><td className="num">{t.n}</td><td className="num">{t.qty.toLocaleString("fr-FR")}</td></tr>
              ))}
              {!byType.length && <tr><td colSpan={3} className="muted">Aucun mouvement.</td></tr>}
            </tbody>
          </table>
          </ZoneAjustee>
        </div>
        <div>
          <h2>Derniers mouvements</h2>
          <ZoneAjustee>
          <table className="list">
            <thead><tr><th>Article</th><th>Type</th><th className="num">Qté</th></tr></thead>
            <tbody>
              {recent.map(({ m: r, product }) => (
                <tr key={r.id}>
                  <td><Link href={`/app/stock/article?id=${r.productId}`}>{product}</Link></td>
                  <td>{MOVEMENT_LABELS[r.type] ?? r.type}</td>
                  <td className="num" style={{ color: r.quantity < 0 ? "#dc2626" : "#059669" }}>{r.quantity > 0 ? "+" : ""}{r.quantity.toLocaleString("fr-FR")}</td>
                </tr>
              ))}
              {!recent.length && <tr><td colSpan={3} className="muted">Aucun mouvement.</td></tr>}
            </tbody>
          </table>
          </ZoneAjustee>
          <p><Link href="/app/stock/mouvements">Voir tous les mouvements →</Link></p>
        </div>
      </div>
    </>
  );
}
