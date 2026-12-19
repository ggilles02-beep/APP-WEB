import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { logEvent } from "@/lib/events";

/** Ré-authentification avant une action sensible (téléchargement ou restauration d'une sauvegarde) : mot de passe de l'utilisateur connecté. */
export async function motDePasseOk(u: { id: string; name: string; tenantId: string }, mdp: string, action: string) {
  const row = mdp ? await db.query.users.findFirst({ where: eq(schema.users.id, u.id), columns: { passwordHash: true } }) : undefined;
  const ok = !!row && (await bcrypt.compare(mdp, row.passwordHash));
  if (!ok) {
    await new Promise((r) => setTimeout(r, 800)); // ralentit les essais répétés
    await logEvent({ tenantId: u.tenantId, userId: u.id, userName: u.name, type: "securite", message: `Mot de passe refusé avant : ${action}` });
  }
  return ok;
}
