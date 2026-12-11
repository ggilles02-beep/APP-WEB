// Crée trois commerces de démonstration (un par métier) avec quelques ventes.
// Usage : npm run db:demo
import "dotenv/config";
import { eq } from "drizzle-orm";
import { db, schema } from "../src/db";
import { createTenant } from "../src/lib/onboarding";
import { recordSale } from "../src/lib/sales";
import { exemplePretAPorter } from "../src/lib/declinaisons";
import { caissesFor } from "../src/lib/metiers";
import { todayParis } from "../src/lib/encaissements";

const DEMOS = [
  { metier: "detail", shopName: "Boutique Lumière", email: "demo-detail@caisse.test" },
  { metier: "restauration", shopName: "Le Bistrot du Port", email: "demo-resto@caisse.test" },
  { metier: "services", shopName: "Salon Éclat", email: "demo-services@caisse.test" },
];

async function main() {
  for (const d of DEMOS) {
    const exists = await db.query.users.findFirst({ where: eq(schema.users.email, d.email) });
    if (exists) {
      console.log(`Déjà présent : ${d.email}`);
      continue;
    }
    const { tenant, user } = await createTenant({ ...d, name: "Démo", password: "demo1234", withDemo: true });
    const prods = await db.query.products.findMany({ where: eq(schema.products.tenantId, tenant.id) });
    if (tenant.settings.modules.clients) {
      await db.insert(schema.customers).values([
        { tenantId: tenant.id, name: "Marie Dupont", phone: "06 12 34 56 78" },
        { tenantId: tenant.id, name: "Karim Benali", phone: "07 98 76 54 32" },
      ]);
    }
    // Une vente demande une journée ouverte sur la caisse (Encaissement > Journée).
    const caisse = caissesFor(tenant.settings).find((c) => !c.unavailable);
    if (caisse) {
      await db.insert(schema.days).values({ tenantId: tenant.id, caisseCode: caisse.code, caisseLabel: caisse.label, workDate: todayParis(), openingFundCents: 15000, sellerName: user.name, openedBy: user.name });
    }
    for (let i = 0; i < 5; i++) {
      const picks = prods.filter((p) => p.type !== "poids").sort(() => Math.random() - 0.5).slice(0, 1 + (i % 3));
      const total = picks.reduce((s, p) => s + p.priceCents, 0);
      await recordSale(tenant.id, user.id, tenant.settings, {
        lines: picks.map((p) => ({ productId: p.id, quantity: 1 })),
        payments: [{ method: i % 2 ? "cb" : "especes", amountCents: i % 2 ? total : Math.ceil(total / 1000) * 1000 }],
        extra: tenant.settings.modules.tables ? { service: "Sur place", table: String(i + 1) } : {},
      });
    }
    if (d.metier === "detail") await exemplePretAPorter(tenant.id, user.id, user.name);
    console.log(`Créé : ${d.shopName} — ${d.email} / demo1234`);
  }
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
