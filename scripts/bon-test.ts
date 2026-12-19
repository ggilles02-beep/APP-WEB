// Paiement par bon d'avoir : solde insuffisant refusé, paiement valide débité, annulation du ticket = solde rétabli.
// Usage : BON=AV000001123 node --conditions=react-server --import tsx scripts/bon-test.ts
import "dotenv/config";
import { and, eq, isNotNull } from "drizzle-orm";
import { db, schema } from "../src/db";
import { cancelSale, recordSale } from "../src/lib/sales";
import { caissesFor } from "../src/lib/metiers";

async function main() {
  const T = "2d54a893-9e9c-4317-90b2-910d1f09b874"; const code = process.env.BON ?? "";
  let ko = 0; const ok = (m: string, v: boolean) => { if (!v) ko++; console.log((v ? "OK   " : "KO   ") + m); };
  const tenant = (await db.query.tenants.findFirst({ where: eq(schema.tenants.id, T) }))!;
  const user = (await db.query.users.findFirst({ where: eq(schema.users.tenantId, T) }))!;
  const caisse = caissesFor(tenant.settings).find((c) => !c.unavailable)!;
  const prod = (await db.query.products.findMany({ where: and(eq(schema.products.tenantId, T), eq(schema.products.active, true), isNotNull(schema.products.stock)), limit: 200 })).find((p) => p.priceCents > 0 && p.priceCents < 4000 && (p.stock ?? 0) > 2 && p.type !== "poids" && p.type !== "generique")!;
  const solde = async () => (await db.query.bons.findFirst({ where: and(eq(schema.bons.tenantId, T), eq(schema.bons.code, code)) }))!.balanceCents;
  const s0 = await solde();
  const vente = (pay: object[]) => recordSale(T, user.id, tenant.settings, { caisseCode: caisse.code, lines: [{ productId: prod.id, quantity: 1 }], payments: pay, extra: { baseTest: "true" } });
  let err = ""; try { await vente([{ method: "avoir", amountCents: prod.priceCents, bon: "INCONNU" }]); } catch (e) { err = (e as Error).message; }
  ok("bon inconnu refusé (" + err.slice(0, 40) + ")", /introuvable/.test(err));
  err = ""; try { await vente([{ method: "avoir", amountCents: s0 + 100000, bon: code }, { method: "especes", amountCents: 1 }]); } catch (e) { err = (e as Error).message; }
  ok("solde insuffisant refusé (" + err.slice(0, 50) + ")", /solde|dépasser|insuffisant/i.test(err));
  const montant = Math.min(prod.priceCents, s0);
  const reste = prod.priceCents - montant;
  const r = await vente(reste > 0 ? [{ method: "avoir", amountCents: montant, bon: code }, { method: "especes", amountCents: reste }] : [{ method: "avoir", amountCents: montant, bon: code }]);
  ok("paiement par bon : solde débité de " + montant, (await solde()) === s0 - montant);
  await cancelSale(T, user.id, r.id, "test bon", tenant.settings);
  ok("annulation : solde rétabli", (await solde()) === s0);
  console.log(ko ? "ECHECS " + ko : "TOUT OK"); process.exit(ko ? 1 : 0);
}
main();
