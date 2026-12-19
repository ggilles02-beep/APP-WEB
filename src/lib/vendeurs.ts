import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";

/** Noms des commerciaux actifs (fichier des commerciaux), pour les listes de choix. */
export async function nomsCommerciaux(tenantId: string): Promise<string[]> {
  const rows = await db.query.vendeurs.findMany({ where: and(eq(schema.vendeurs.tenantId, tenantId), eq(schema.vendeurs.active, true)), orderBy: asc(schema.vendeurs.name), columns: { name: true } });
  return rows.map((r) => r.name);
}

/** Vendeur rattaché à un utilisateur (null si aucun). */
export async function vendeurDe(tenantId: string, userId: string) {
  return (await db.query.vendeurs.findFirst({ where: and(eq(schema.vendeurs.tenantId, tenantId), eq(schema.vendeurs.userId, userId)) })) ?? null;
}

/** Nom à porter sur les pièces : celui du vendeur rattaché, sinon celui de l'utilisateur (comportement inchangé sans rattachement). */
export async function nomCommercial(tenantId: string, user: { id: string; name: string }): Promise<string> {
  const v = await vendeurDe(tenantId, user.id);
  return v && v.active ? v.name : user.name;
}

/** Rattache un utilisateur à un vendeur : "" = aucun, "nouveau" = crée un vendeur du même nom, sinon id d'un vendeur libre. Un vendeur n'a qu'un utilisateur. */
export async function rattacherVendeur(tenantId: string, user: { id: string; name: string; active: boolean }, choix: string): Promise<void> {
  const actuel = await vendeurDe(tenantId, user.id);
  if (choix === "" ) { if (actuel) await db.update(schema.vendeurs).set({ userId: null }).where(eq(schema.vendeurs.id, actuel.id)); return; }
  if (actuel && actuel.id === choix) return;
  if (actuel) await db.update(schema.vendeurs).set({ userId: null }).where(eq(schema.vendeurs.id, actuel.id));
  if (choix === "nouveau") { await db.insert(schema.vendeurs).values({ tenantId, name: user.name, active: user.active, userId: user.id }); return; }
  const cible = await db.query.vendeurs.findFirst({ where: and(eq(schema.vendeurs.id, choix), eq(schema.vendeurs.tenantId, tenantId)) });
  if (!cible || cible.userId) return;
  await db.update(schema.vendeurs).set({ userId: user.id }).where(eq(schema.vendeurs.id, cible.id));
}

/** Nom du vendeur actif rattaché, par identifiant d'utilisateur (pour afficher le vendeur à la caisse). */
export async function nomsVendeursParUtilisateur(tenantId: string): Promise<Map<string, string>> {
  const rows = await db.query.vendeurs.findMany({ where: and(eq(schema.vendeurs.tenantId, tenantId), eq(schema.vendeurs.active, true)), columns: { name: true, userId: true } });
  return new Map(rows.filter((r) => r.userId).map((r) => [r.userId as string, r.name]));
}
