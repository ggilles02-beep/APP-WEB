// Compte gérant permanent de GYL sur l'aperçu : espace de démonstration rempli (base de test), créé une seule fois.
// Lancé au build après la migration ; ne fait rien si le compte existe déjà (survit aux redéploiements).
// Le mot de passe n'est pas dans le dépôt : seule son empreinte bcrypt l'est.
import "dotenv/config";
import { eq } from "drizzle-orm";
import { db, schema } from "../src/db";
import { createTenant } from "../src/lib/onboarding";
import { caissesFor } from "../src/lib/metiers";
import { alimenterBaseTest } from "../src/lib/base-test";

const EMAIL = "gyl@caisse.test";
const EMPREINTE = "$2b$12$Q46Fk9d9QxJYcF4Nxj0AXu6ADCnmn6OOV8YZ.kGbw6MOAjMrdjSUS";

async function main() {
  if (!process.env.DATABASE_URL || process.env.VERCEL_ENV === "production") return;
  let user = await db.query.users.findFirst({ where: eq(schema.users.email, EMAIL) });
  let tenant = user ? await db.query.tenants.findFirst({ where: eq(schema.tenants.id, user.tenantId) }) : null;
  if (!user || !tenant) {
    const c = await createTenant({ shopName: "Espace GYL", metier: "detail", name: "GYL", email: EMAIL, password: crypto.randomUUID(), withDemo: true });
    user = c.user; tenant = c.tenant;
    await db.update(schema.users).set({ passwordHash: EMPREINTE }).where(eq(schema.users.id, user.id));
    const settings = { ...tenant.settings, company: { ...(tenant.settings.company ?? {}), espaceDemo: true } };
    await db.update(schema.tenants).set({ settings }).where(eq(schema.tenants.id, tenant.id));
    tenant = { ...tenant, settings };
  }
  // GYL teste tous les métiers dans cet espace : le plan de salle (Gestion des tables) y est actif dès la création, activable ou non ensuite dans Paramètres > Activité et modules.
  const co = tenant.settings.company as Record<string, unknown> | undefined;
  if (co?.modulesSalle !== true) {
    const settings = { ...tenant.settings, modules: { ...tenant.settings.modules, salle: true, tables: true }, company: { ...(co ?? {}), modulesSalle: true } as typeof tenant.settings.company };
    await db.update(schema.tenants).set({ settings }).where(eq(schema.tenants.id, tenant.id));
    tenant = { ...tenant, settings };
    console.log("Compte GYL : plan de salle activé.");
  }
  if ((tenant.settings.company as Record<string, unknown> | undefined)?.comptePret === true) { console.log("Compte GYL déjà présent."); return; }
  const settings = tenant.settings;
  const jour = new Date().toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" });
  const caisse = caissesFor(settings).find((c) => !c.unavailable);
  const ouverte = await db.query.days.findFirst({ where: eq(schema.days.tenantId, tenant.id) });
  if (caisse && !ouverte) await db.insert(schema.days).values({ tenantId: tenant.id, caisseCode: caisse.code, caisseLabel: caisse.label, workDate: jour, openingFundCents: 15000, sellerName: user.name, openedBy: user.name });
  const t0 = Date.now();
  const rapport = await alimenterBaseTest({ id: tenant.id, settings }, { id: user.id, name: user.name }, { articles: 60, clients: 15, fournisseurs: 4, pieces: 6, tickets: 30, jours: 30 });
  await db.update(schema.tenants).set({ settings: { ...settings, company: { ...(settings.company ?? {}), comptePret: true } as typeof settings.company } }).where(eq(schema.tenants.id, tenant.id));
  console.log("Compte GYL prêt : " + EMAIL + " — " + rapport.join(" · ") + " (" + Math.round((Date.now() - t0) / 1000) + " s)");
}

main().then(() => process.exit(0)).catch((e) => { console.error("Compte GYL : échec (non bloquant)", e); process.exit(0); });
