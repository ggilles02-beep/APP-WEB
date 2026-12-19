// Quelques tickets du jour pour tester (consultation, annulation, articles vendus, reprise) dans les espaces de démonstration.
// Paiement simple et multiple (CB + espèces). Marqués extra.baseTest = "true" comme la base de test.
// Usage : npx tsx scripts/tickets-test.ts [nombre par espace, 8 par défaut]
import "dotenv/config";
import { and, eq, gt, like } from "drizzle-orm";
import { db, schema } from "../src/db";
import { recordSale } from "../src/lib/sales";
import { caissesFor } from "../src/lib/metiers";

async function main() {
  const n = Number(process.argv[2]) || 8;
  const users = await db.query.users.findMany({ where: like(schema.users.email, "demo-%@caisse.test") });
  for (const u of users) {
    const tenant = await db.query.tenants.findFirst({ where: eq(schema.tenants.id, u.tenantId) });
    if (!tenant) continue;
    const caisse = caissesFor(tenant.settings).find((c) => !c.unavailable);
    if (!caisse) { console.log(`${u.email} : aucune caisse`); continue; }
    const ouverte = await db.query.days.findFirst({ where: and(eq(schema.days.tenantId, tenant.id), eq(schema.days.caisseCode, caisse.code), eq(schema.days.status, "open")) });
    if (!ouverte) await db.insert(schema.days).values({ tenantId: tenant.id, caisseCode: caisse.code, caisseLabel: caisse.label, workDate: new Date().toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" }), openingFundCents: 15000, sellerName: u.name, openedBy: u.name });
    const produits = (await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenant.id), eq(schema.products.active, true), gt(schema.products.priceCents, 0)), limit: 200 }))
      .filter((p) => p.type !== "generique");
    const clients = await db.query.customers.findMany({ where: and(eq(schema.customers.tenantId, tenant.id), eq(schema.customers.type, "client")), limit: 20 });
    const modes = tenant.settings.paymentMethods ?? ["especes", "cb"];
    const cb = modes.find((m) => m === "cb" || m === "carte") ?? modes[0];
    const faits: string[] = [];
    for (let k = 0; k < n && produits.length; k++) {
      const lignes = Array.from({ length: 1 + (k % 4) }, (_, i) => ({ productId: produits[(k * 7 + i * 3) % produits.length].id, quantity: 1 + ((k + i) % 2) }));
      const brut = lignes.reduce((s, l) => s + produits.find((p) => p.id === l.productId)!.priceCents * l.quantity, 0);
      // Les promotions peuvent baisser le total : le dernier règlement est en espèces (rendu possible), sauf paiement carte seul.
      const genre = k % 3; // 0 espèces, 1 carte seule, 2 carte + espèces
      const payments = genre === 0 ? [{ method: "especes", amountCents: Math.ceil(brut / 500) * 500 }]
        : genre === 1 ? [{ method: cb, amountCents: brut }]
        : [{ method: cb, amountCents: Math.floor(brut / 2) }, { method: "especes", amountCents: brut - Math.floor(brut / 2) }];
      try {
        const r = await recordSale(tenant.id, u.id, tenant.settings, {
          lines: lignes, payments, customerId: k % 3 === 1 && clients.length ? clients[k % clients.length].id : null, caisseCode: caisse.code, extra: { baseTest: "true" },
        });
        faits.push(`N° ${r.number} ${genre === 2 ? "CB+espèces" : genre === 1 ? "CB" : "espèces"}`);
      } catch (e) {
        // Carte seule refusée si une promo baisse le total sous le montant : on repasse en espèces.
        try {
          const r = await recordSale(tenant.id, u.id, tenant.settings, { lines: lignes, payments: [{ method: "especes", amountCents: Math.ceil(brut / 500) * 500 }], caisseCode: caisse.code, extra: { baseTest: "true" } });
          faits.push(`N° ${r.number} espèces`);
        } catch (e2) { console.log(`${u.email} ticket ${k + 1} refusé : ${(e2 as Error).message} (${(e as Error).message})`); }
      }
    }
    console.log(`${u.email} (${caisse.label}) : ${faits.length} ticket(s) — ${faits.join(", ")}`);
  }
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
