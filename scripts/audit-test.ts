// Tests de l'audit côté serveur : quantité décimale refusée (V6) et vente bloquée si le dépôt de la caisse n'a pas le stock (V7).
// Usage : node --conditions=react-server --import tsx scripts/audit-test.ts
import "dotenv/config";
import { and, eq, isNotNull } from "drizzle-orm";
import { db, schema } from "../src/db";
import { recordSale } from "../src/lib/sales";
import { caissesFor } from "../src/lib/metiers";

async function main() {
  const T = "2d54a893-9e9c-4317-90b2-910d1f09b874";
  let ko = 0; const ok = (m: string, v: boolean) => { if (!v) ko++; console.log((v ? "OK   " : "KO   ") + m); };
  const tenant = (await db.query.tenants.findFirst({ where: eq(schema.tenants.id, T) }))!;
  const user = (await db.query.users.findFirst({ where: eq(schema.users.tenantId, T) }))!;
  const caisse = caissesFor(tenant.settings).find((c) => !c.unavailable)!;
  const prod = (await db.query.products.findMany({ where: and(eq(schema.products.tenantId, T), eq(schema.products.active, true), isNotNull(schema.products.stock)), limit: 200 })).find((p) => p.priceCents > 0 && (p.stock ?? 0) > 2 && p.type !== "poids" && p.type !== "generique")!;
  const vente = (settings: typeof tenant.settings, quantity: number) => recordSale(T, user.id, settings, { caisseCode: caisse.code, lines: [{ productId: prod.id, quantity }], payments: [{ method: "especes", amountCents: Math.round(prod.priceCents * quantity) + 100000 }], extra: { baseTest: "true" } });
  let err = ""; try { await vente(tenant.settings, 1.5); } catch (e) { err = (e as Error).message; }
  ok("V6 : quantité 1,5 refusée (" + err.slice(0, 60) + ")", /n'est pas acceptée/.test(err));
  const bloque = { ...tenant.settings, caisses: caissesFor(tenant.settings).map((c) => (c.code === caisse.code ? { ...c, options: { ...(c.options ?? {}), gestion: { ...(c.options?.gestion ?? {}), stockNegatif: "bloquer" } } } : c)) } as typeof tenant.settings;
  err = ""; try { await vente(bloque, 100000 > (prod.stock ?? 0) ? Math.ceil((prod.stock ?? 0) + 50) : 1); } catch (e) { err = (e as Error).message; }
  ok("V7 : vente refusée au serveur, stock du dépôt insuffisant (" + err.slice(0, 70) + ")", /stock insuffisant/.test(err));
  err = ""; try { await vente(bloque, 1); } catch (e) { err = (e as Error).message; }
  ok("V7 : une vente dans le stock passe encore (" + (err || "ok") + ")", !/stock insuffisant/.test(err));
  console.log(ko ? "ECHECS " + ko : "TOUT OK"); process.exit(ko ? 1 : 0);
}
main();
