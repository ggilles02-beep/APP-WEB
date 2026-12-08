import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { articlesMouvementes } from "@/lib/mouvements";
import { SuppressionForm, type SuppRow } from "./SuppressionForm";

export default async function SuppressionSeriePage() {
  const { tenant } = await requireManager();
  const [cats, prods, mouv] = await Promise.all([
    db.query.categories.findMany({ where: eq(schema.categories.tenantId, tenant.id), orderBy: asc(schema.categories.position) }),
    db.query.products.findMany({ where: eq(schema.products.tenantId, tenant.id), orderBy: asc(schema.products.name), columns: { id: true, parentId: true, sku: true, name: true, categoryId: true, priceCents: true, active: true, profile: true } }),
    articlesMouvementes(tenant.id),
  ]);
  const kids = new Map<string, string[]>();
  for (const x of prods) if (x.parentId) kids.set(x.parentId, [...(kids.get(x.parentId) ?? []), x.id]);
  const catName = new Map(cats.map((c) => [c.id, c.name]));
  const rows: SuppRow[] = prods
    .filter((x) => !x.parentId)
    .map((x) => {
      const k = kids.get(x.id) ?? [];
      const raisons = new Set([...(mouv.get(x.id) ?? []), ...k.flatMap((id) => mouv.get(id) ?? [])]);
      return {
        id: x.id, sku: x.sku ?? "", name: x.name, categorie: x.categoryId ? catName.get(x.categoryId) ?? "" : "",
        famille: typeof x.profile.famille === "string" ? x.profile.famille : "", marque: typeof x.profile.marque === "string" ? x.profile.marque : "",
        priceCents: x.priceCents, active: x.active, kids: k.length, mouv: [...raisons],
      };
    });
  return (
    <>
      <div className="row"><h1>Suppression en série des articles</h1></div>
      <p className="muted" style={{ margin: "-.3rem 0 .5rem", fontSize: ".84rem" }}>
        Seuls les articles jamais mouvementés (aucune vente, commande, réception, inventaire, mouvement de stock, table ni rendez-vous) peuvent être supprimés. Les autres peuvent être désactivés.
      </p>
      <SuppressionForm rows={rows} categories={cats.map((c) => c.name)} />
    </>
  );
}
