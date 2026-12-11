import { ZoneAjustee } from "@/components/ZoneAjustee";
import Link from "next/link";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { readFilters } from "@/lib/encaissements";
import { betweenDays } from "@/lib/periode";
import { stockList } from "@/lib/stock";
import { PeriodFilter } from "@/components/PeriodFilter";

/** Tableau de bord par article : entrées, sorties, ventes, inventaires sur la période. */
export default async function ParArticle({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant } = await requireRight("gestion");
  const sp = await searchParams;
  const f = readFilters({ du: sp.du ?? new Date().toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" }).slice(0, 8) + "01", au: sp.au });
  const m = schema.stockMovements;
  const sums = await db
    .select({ id: m.productId, type: m.type, q: sql<number>`sum(${m.quantity})::float` })
    .from(m)
    .where(and(eq(m.tenantId, tenant.id), betweenDays(m.createdAt, f.from, f.to)))
    .groupBy(m.productId, m.type);
  const by = new Map<string, Record<string, number>>();
  for (const s of sums) by.set(s.id, { ...(by.get(s.id) ?? {}), [s.type]: s.q });
  const rows = await stockList(tenant.id);
  const n = (v?: number) => (v ? `${v > 0 ? "+" : ""}${v.toLocaleString("fr-FR")}` : "—");
  return (
    <>
      <h1>Tableau de bord par article</h1>
      <PeriodFilter base="/app/stock/par-article" from={f.from} to={f.to} />
      <ZoneAjustee>
        <table className="list">
          <thead><tr><th>Article</th><th className="num">Entrées</th><th className="num">Sorties</th><th className="num">Ventes</th><th className="num">Annulations</th><th className="num">Inventaires / ajust.</th><th className="num">Variation</th><th className="num">Stock actuel</th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const d = by.get(r.id) ?? {};
              const total = Object.values(d).reduce((a, b) => a + b, 0);
              return (
                <tr key={r.id}>
                  <td><Link href={`/app/stock/article?id=${r.id}`}>{r.name}</Link></td>
                  <td className="num">{n(d.entree)}</td>
                  <td className="num">{n(d.sortie)}</td>
                  <td className="num">{n(d.vente)}</td>
                  <td className="num">{n(d.annulation)}</td>
                  <td className="num">{n((d.inventaire ?? 0) + (d.ajustement ?? 0))}</td>
                  <td className="num"><b>{n(Math.round(total * 1000) / 1000)}</b></td>
                  <td className="num">{(r.stock ?? 0).toLocaleString("fr-FR")}</td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={8} className="muted">Aucun article suivi en stock.</td></tr>}
          </tbody>
        </table>
      </ZoneAjustee>
    </>
  );
}
