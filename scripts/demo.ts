import { FUSEAU } from "../src/lib/fuseau";
// Crée trois commerces de démonstration (un par métier) avec des données fictives prêtes à montrer.
// Usage : npm run db:demo   (l'installation Windows le lance au premier démarrage et après « Réinitialiser la démo »)
// Toutes les données sont inventées : aucun nom, logo ni donnée réelle d'un tiers.
import "dotenv/config";
import bcrypt from "bcryptjs";
import { and, eq } from "drizzle-orm";
import { db, schema } from "../src/db";
import { createTenant } from "../src/lib/onboarding";
import { recordSale } from "../src/lib/sales";
import { caissesFor, type TenantSettings } from "../src/lib/metiers";
import { FUSEAU } from "../src/lib/fuseau";
import { exemplePretAPorter } from "../src/lib/declinaisons";

const DEMOS = [
  { metier: "detail", shopName: "Boutique Lumière", email: "demo-detail@caisse.test" },
  { metier: "restauration", shopName: "Le Bistrot du Port", email: "demo-resto@caisse.test" },
  { metier: "services", shopName: "Salon Éclat", email: "demo-services@caisse.test" },
];

const CLIENTS = [
  { name: "Marie Dupont", phone: "06 12 34 56 78", email: "marie.dupont@exemple.test" },
  { name: "Karim Benali", phone: "07 98 76 54 32", email: "karim.benali@exemple.test" },
  { name: "Sophie Martin", phone: "06 45 23 11 90", email: "" },
  { name: "Lucas Bernard", phone: "06 70 80 90 10", email: "" },
];

const jour = (decalage = 0) => { const d = new Date(); d.setDate(d.getDate() + decalage); return d.toLocaleDateString("fr-CA", { timeZone: FUSEAU }); };

/** Restauration : groupes d'options partagés (Administration > Articles) et propres à certains articles. */
async function optionsRestauration(tenantId: string, settings: TenantSettings) {
  const company = { ...(settings.company ?? {}) };
  company.articles = {
    ...(company.articles ?? {}),
    groupesPartages: [
      "Cuisson : Bleu, Saignant, À point, Bien cuit",
      "Accompagnement : Frites maison, Salade verte, Légumes du marché +1,50 ; choix 1",
      "Sauce : Poivre, Béarnaise, Roquefort +1 ; facultatif",
    ].join("\n"),
  };
  await db.update(schema.tenants).set({ settings: { ...settings, company } }).where(eq(schema.tenants.id, tenantId));
  const cat = await db.query.categories.findFirst({ where: and(eq(schema.categories.tenantId, tenantId), eq(schema.categories.name, "Plats")) });
  const plats = [
    { sku: "A0101", name: "Entrecôte grillée", priceCents: 2290, groupes: [{ partage: "Cuisson" }, { partage: "Accompagnement" }, { partage: "Sauce" }] },
    { sku: "A0102", name: "Pavé de saumon", priceCents: 1890, groupes: [{ partage: "Accompagnement" }] },
  ];
  for (const p of plats) {
    await db.insert(schema.products).values({ tenantId, sku: p.sku, categoryId: cat?.id ?? null, name: p.name, priceCents: p.priceCents, vatRate: 1000, type: "produit", attributes: { poste: "Cuisine" }, profile: { groupesOptions: JSON.stringify(p.groupes) }, stock: 20 });
  }
  // Burger : cuisson et accompagnement partagés + un groupe propre (suppléments).
  const burger = await db.query.products.findFirst({ where: and(eq(schema.products.tenantId, tenantId), eq(schema.products.name, "Burger maison")) });
  if (burger) await db.update(schema.products).set({ profile: { ...burger.profile, groupesOptions: JSON.stringify([{ partage: "Cuisson" }, { partage: "Accompagnement" }, { nom: "Suppléments", min: 0, max: 3, choix: [{ nom: "Cheddar", supp: 100 }, { nom: "Bacon", supp: 150 }, { nom: "Oignons confits", supp: 80 }] }]) } }).where(eq(schema.products.id, burger.id));
  const cafe = await db.query.products.findFirst({ where: and(eq(schema.products.tenantId, tenantId), eq(schema.products.name, "Café")) });
  if (cafe) await db.update(schema.products).set({ profile: { ...cafe.profile, groupesOptions: JSON.stringify([{ nom: "Lait", min: 0, max: 1, choix: [{ nom: "Nuage de lait", supp: 0 }, { nom: "Lait d'avoine", supp: 30 }], poste: "Bar" }]) } }).where(eq(schema.products.id, cafe.id));
  // Réservations de tables pour ce soir.
  await db.insert(schema.reservationsTables).values([
    { tenantId, tableCode: "4", day: jour(), heure: "19:30", covers: 4, nom: "Famille Moreau", telephone: "06 11 22 33 44", createdBy: "Démo" },
    { tenantId, tableCode: "21", day: jour(), heure: "20:00", covers: 2, nom: "M. Laurent", telephone: "06 55 66 77 88", note: "Anniversaire", createdBy: "Démo" },
  ]);
}

/** Services : deux prestataires et des rendez-vous aujourd'hui et demain. */
async function planningServices(tenantId: string, clients: { id: string; name: string }[]) {
  const hash = await bcrypt.hash("demo1234", 10);
  await db.insert(schema.users).values([
    { tenantId, email: "lea@salon-eclat.test", name: "Léa", passwordHash: hash, role: "vendeur" },
    { tenantId, email: "hugo@salon-eclat.test", name: "Hugo", passwordHash: hash, role: "vendeur" },
  ]);
  const prods = await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenantId), eq(schema.products.type, "prestation")) });
  const presta = (nom: string) => prods.find((p) => p.name === nom);
  const rdv = (decalage: number, start: string, prestataire: string, client: number, nom: string) => {
    const p = presta(nom);
    const c = clients[client % clients.length];
    return { tenantId, day: jour(decalage), start, durationMin: Number(p?.attributes.duree ?? 30) || 30, prestataire, customerId: c?.id ?? null, customerName: c?.name ?? "", productId: p?.id ?? null, prestation: nom, createdBy: "Démo" };
  };
  await db.insert(schema.appointments).values([
    rdv(0, "09:00", "Léa", 0, "Coupe femme"),
    rdv(0, "10:00", "Léa", 2, "Coloration"),
    rdv(0, "09:30", "Hugo", 1, "Coupe homme"),
    rdv(0, "11:00", "Hugo", 3, "Coupe homme"),
    rdv(0, "14:30", "Léa", 3, "Coupe femme"),
    rdv(1, "10:00", "Hugo", 0, "Coloration"),
  ]);
}

async function main() {
  for (const d of DEMOS) {
    const exists = await db.query.users.findFirst({ where: eq(schema.users.email, d.email) });
    if (exists) {
      console.log(`Déjà présent : ${d.email}`);
      continue;
    }
    const { tenant, user } = await createTenant({ ...d, name: "Démo", password: "demo1234", withDemo: true });
    // Espace de démonstration : seul à pouvoir utiliser la base de test (C5 de l'audit).
    const settings: TenantSettings = { ...tenant.settings, company: { ...(tenant.settings.company ?? {}), espaceDemo: true } };
    await db.update(schema.tenants).set({ settings }).where(eq(schema.tenants.id, tenant.id));
    const clients = settings.modules.clients
      ? await db.insert(schema.customers).values(CLIENTS.map((c) => ({ tenantId: tenant.id, name: c.name, phone: c.phone, email: c.email || null }))).returning({ id: schema.customers.id, name: schema.customers.name })
      : [];
    if (d.metier === "restauration") await optionsRestauration(tenant.id, settings);
    if (d.metier === "services") await planningServices(tenant.id, clients);
    const prods = await db.query.products.findMany({ where: eq(schema.products.tenantId, tenant.id) });
    // Pas de vente sans journée ouverte (P6 de l'audit) : on ouvre celle de la caisse avant les ventes.
    const caisse = caissesFor(tenant.settings).find((c) => !c.unavailable);
    if (caisse) await db.insert(schema.days).values({ tenantId: tenant.id, caisseCode: caisse.code, caisseLabel: caisse.label, workDate: jour(), openingFundCents: 15000, sellerName: user.name, openedBy: user.name });
    const t = await db.query.tenants.findFirst({ where: eq(schema.tenants.id, tenant.id) });
    for (let i = 0; i < 8; i++) {
      const picks = prods.filter((p) => p.type !== "poids").sort(() => Math.random() - 0.5).slice(0, 1 + (i % 3));
      const total = picks.reduce((s, p) => s + p.priceCents, 0);
      await recordSale(tenant.id, user.id, t!.settings, {
        lines: picks.map((p) => ({ productId: p.id, quantity: 1 })),
        payments: [{ method: i % 2 ? "cb" : "especes", amountCents: i % 2 ? total : Math.ceil(total / 1000) * 1000 }],
        extra: t!.settings.modules.tables ? { service: "Sur place", table: String(i + 1) } : {},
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
