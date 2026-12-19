import "server-only";
import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { caissesFor, type TenantSettings } from "./metiers";
import { currentPoste } from "./poste";
import { reglage } from "./reglages-caisse";
import { todayParis } from "./encaissements";

/**
 * Alertes de l'accueil (fiche caisse > Journée > Alertes) : celles cochées sur la caisse du poste (ou la première caisse).
 * Branchées : caisses restées ouvertes d'un jour précédent, annonces non validées, demandes de transfert, inventaires en cours.
 * Chèques différés et propositions (transfert, commande, achat) : pas de données à signaler, restent enregistrés seulement.
 */
export async function alertesAccueil(tenant: { id: string; settings: TenantSettings }, droit: (href: string) => boolean): Promise<{ href: string; texte: string }[]> {
  const poste = await currentPoste(tenant.settings);
  const caisses = caissesFor(tenant.settings);
  const caisse = caisses.find((c) => c.code === poste?.caisseCode) ?? caisses[0];
  const on = (k: string) => reglage<boolean>(caisse?.prefs, k) === true;
  const out: { href: string; texte: string }[] = [];
  if (on("alCaissesOuvertes")) {
    const anciens = await db.select({ l: schema.days.caisseLabel }).from(schema.days).where(and(eq(schema.days.tenantId, tenant.id), eq(schema.days.status, "open"), lt(schema.days.workDate, todayParis())));
    if (anciens.length) out.push({ href: "/app/journee/fermeture", texte: `${anciens.length} caisse(s) ouverte(s) depuis un jour précédent : ${anciens.map((x) => x.l).join(", ")}` });
  }
  if (on("alAnnonces") && droit("/app/achats/annonces")) {
    const n = (await db.select({ id: schema.annonces.id }).from(schema.annonces).where(and(eq(schema.annonces.tenantId, tenant.id), inArray(schema.annonces.status, ["annoncee", "partielle"])))).length;
    if (n) out.push({ href: "/app/achats/annonces", texte: `${n} annonce(s) de livraison non validée(s)` });
  }
  if (on("alDemandeTransfert") && droit("/app/stock/transferts")) {
    const n = (await db.select({ id: schema.transferts.id }).from(schema.transferts).where(and(eq(schema.transferts.tenantId, tenant.id), eq(schema.transferts.status, "demande")))).length;
    if (n) out.push({ href: "/app/stock/transferts", texte: `${n} demande(s) de transfert à traiter` });
  }
  if (on("alInventaire") && droit("/app/stock/inventaires")) {
    const n = (await db.select({ id: schema.inventories.id }).from(schema.inventories).where(and(eq(schema.inventories.tenantId, tenant.id), eq(schema.inventories.status, "en_cours")))).length;
    if (n) out.push({ href: "/app/stock/inventaires", texte: `${n} inventaire(s) en cours` });
  }
  if (on("alEcartsPrix") && droit("/app/ventes")) {
    const depuis = new Date(Date.now() - 7 * 86400000);
    const n = (await db.select({ id: schema.sales.id }).from(schema.sales).where(and(eq(schema.sales.tenantId, tenant.id), gte(schema.sales.createdAt, depuis), sql`${schema.sales.extra} ->> 'ecartPrix' is not null`))).length;
    if (n) out.push({ href: "/app/ventes", texte: `${n} ticket(s) vendu(s) hors connexion avec un écart de prix, sur 7 jours` });
  }
  return out;
}
