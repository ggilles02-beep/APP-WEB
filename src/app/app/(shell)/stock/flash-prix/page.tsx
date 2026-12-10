import { ZoneAjustee } from "@/components/ZoneAjustee";
import Link from "next/link";
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { formatVat } from "@/lib/metiers";

/** Flash article (prix de vente) : prix TTC / HT, prix d'achat, marge, taux de marque et coefficient. */
export default async function FlashPrix({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { tenant } = await requireRight("gestion");
  const { q = "" } = await searchParams;
  const all = await db
    .select({ p: schema.products, category: schema.categories.name })
    .from(schema.products)
    .leftJoin(schema.categories, eq(schema.categories.id, schema.products.categoryId))
    .where(and(eq(schema.products.tenantId, tenant.id)))
    .orderBy(asc(schema.products.name));
  const rows = q ? all.filter(({ p, category }) => `${p.name} ${p.sku ?? ""} ${category ?? ""}`.toLowerCase().includes(q.toLowerCase())) : all;
  const pct = (v: number) => `${v.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;
  return (
    <>
      <h1>Flash article (prix de vente)</h1>
      <form className="card row" style={{ marginBottom: "1.2rem", alignItems: "flex-end" }}>
        <div style={{ flex: 1, minWidth: 220 }}><label htmlFor="q">Article, référence ou catégorie</label><input id="q" name="q" defaultValue={q} placeholder="Rechercher ou scanner…" autoFocus /></div>
        <button className="btn btn-primary">Chercher</button>
      </form>
      <ZoneAjustee>
        <table className="list">
          <thead><tr><th>Article</th><th>Catégorie</th><th className="num">Prix TTC</th><th className="num">TVA</th><th className="num">Prix HT</th><th className="num">Prix d&apos;achat HT</th><th className="num">Marge HT</th><th className="num">Taux de marque</th><th className="num">Coef.</th></tr></thead>
          <tbody>
            {rows.map(({ p, category }) => {
              const ht = Math.round(p.priceCents / (1 + p.vatRate / 10000));
              const marge = p.costCents != null ? ht - p.costCents : null;
              return (
                <tr key={p.id} style={p.active ? undefined : { opacity: .55 }}>
                  <td><Link href={`/app/articles/fiche?id=${p.id}`}>{p.name}</Link>{p.sku && <small className="muted"> · {p.sku}</small>}</td>
                  <td>{category ?? "—"}</td>
                  <td className="num"><b>{euros(p.priceCents)}</b></td>
                  <td className="num">{formatVat(p.vatRate)}</td>
                  <td className="num">{euros(ht)}</td>
                  <td className="num">{p.costCents != null ? euros(p.costCents) : "—"}</td>
                  <td className="num" style={{ color: marge !== null && marge < 0 ? "#dc2626" : undefined }}>{marge !== null ? euros(marge) : "—"}</td>
                  <td className="num">{marge !== null && ht ? pct((marge / ht) * 100) : "—"}</td>
                  <td className="num">{p.costCents ? (p.priceCents / p.costCents).toLocaleString("fr-FR", { maximumFractionDigits: 2 }) : "—"}</td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={9} className="muted">Aucun article trouvé.</td></tr>}
          </tbody>
        </table>
      </ZoneAjustee>
      <p className="muted" style={{ fontSize: ".85rem" }}>Taux de marque = marge HT ÷ prix de vente HT. Coefficient = prix TTC ÷ prix d&apos;achat HT. Un clic sur l&apos;article ouvre sa fiche pour changer le prix.</p>
    </>
  );
}
