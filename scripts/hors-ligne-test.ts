import "dotenv/config";
import { and, eq } from "drizzle-orm";
import { db, schema } from "../src/db";
import { enregistrerVenteHorsLigne, empreinteTicket } from "../src/lib/sales-hors-ligne";
import { sql } from "drizzle-orm";

async function main() {
  const u = await db.query.users.findFirst({ where: eq(schema.users.email, "demo-detail@caisse.test") });
  const tenant = (await db.query.tenants.findFirst({ where: eq(schema.tenants.id, u!.tenantId) }))!;
  const caisse = "001";
  const r = await db.execute(sql`SELECT last_number, last_hash FROM caisse_compteurs WHERE tenant_id=${tenant.id} AND caisse=${caisse}`);
  const c = (r.rows ?? r)[0] as { last_number: number; last_hash: string };
  const p = (await db.query.products.findFirst({ where: and(eq(schema.products.tenantId, tenant.id), eq(schema.products.active, true)) }))!;
  const faire = (n: number, prev: string, id: string, prix = p.priceCents) => {
    const at = new Date().toISOString();
    const lines = [{ productId: p.id, label: p.name, quantity: 1, unitPriceCents: prix, vatRate: p.vatRate, discountCents: 0, totalCents: prix }];
    const vat = Math.round(prix - prix / (1 + p.vatRate / 10000));
    const hash = empreinteTicket({ prev, tenantId: tenant.id, caisse, number: n, total: prix, vat, at, lines: [[p.id, 1, prix]] });
    return { clientId: id, caisseCode: caisse, number: n, prev, hash, createdAt: at, lines, payments: [{ method: "especes", amountCents: prix }], totalCents: prix, vatCents: vat, extra: {} };
  };
  const id = "t" + Date.now();
  const t1 = faire(c.last_number + 1, c.last_hash, id + "a", p.priceCents + 10);
  const r1 = await enregistrerVenteHorsLigne(tenant.id, u!.id, tenant.settings, t1);
  console.log("1 enregistré (écart de prix attendu 1) :", JSON.stringify(r1));
  const r2 = await enregistrerVenteHorsLigne(tenant.id, u!.id, tenant.settings, t1);
  console.log("2 rejeu sans doublon (deja=true) :", JSON.stringify(r2));
  const t3 = faire(c.last_number + 5, t1.hash, id + "c");
  console.log("3 hors séquence refusé :", JSON.stringify(await enregistrerVenteHorsLigne(tenant.id, u!.id, tenant.settings, t3)));
  const t4 = faire(c.last_number + 2, "mauvaise", id + "d");
  console.log("4 chaîne rompue refusée :", JSON.stringify(await enregistrerVenteHorsLigne(tenant.id, u!.id, tenant.settings, t4)));
  const t5 = { ...faire(c.last_number + 2, t1.hash, id + "e"), totalCents: 1 };
  console.log("5 empreinte falsifiée refusée :", JSON.stringify(await enregistrerVenteHorsLigne(tenant.id, u!.id, tenant.settings, t5)));
  const t6 = faire(c.last_number + 2, t1.hash, id + "f");
  console.log("6 suivant accepté :", JSON.stringify(await enregistrerVenteHorsLigne(tenant.id, u!.id, tenant.settings, t6)));
  process.exit(0);
}
main();
