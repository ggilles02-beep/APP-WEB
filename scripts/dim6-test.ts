import { db, schema } from "../src/db";
import { eq } from "drizzle-orm";
import { genererDeclinaisons } from "../src/lib/declinaisons";
const T = "2d54a893-9e9c-4317-90b2-910d1f09b874";
(async () => {
  const mk = (n: number, dim: number) => ({ dim, grille: "G" + dim, values: Array.from({ length: n }, (_, i) => `v${dim}_${i}`) });
  const [p] = await db.insert(schema.products).values({ tenantId: T, name: "TEST6DIM", sku: "T6D-" + Date.now(), type: "produit", priceCents: 100, vatRate: 2000, stock: null, attributes: {}, profile: {} }).returning();
  let ko = 0; const ok = (m: string, v: boolean) => { if (!v) ko++; console.log((v ? "OK  " : "KO  ") + " " + m); };
  const r = await genererDeclinaisons(p, [mk(4, 1), mk(3, 2), mk(3, 3), mk(3, 4), mk(3, 5), mk(3, 6)] as never, false, "test");
  ok(`6 dimensions, 972 combinaisons créées (> ancienne limite 500) : ${r.created}`, r.created === 972);
  let err = "";
  try { await genererDeclinaisons(p, [mk(5, 1), mk(5, 2), mk(5, 3), mk(5, 4), mk(5, 5)] as never, false, "test"); } catch (e) { err = (e as Error).message; }
  ok("3125 combinaisons refusées : " + err.slice(0, 60), /Trop de combinaisons/.test(err));
  await db.delete(schema.products).where(eq(schema.products.parentId, p.id));
  await db.delete(schema.products).where(eq(schema.products.id, p.id));
  console.log(ko ? "KO " + ko : "TOUT OK"); process.exit(ko ? 1 : 0);
})();
