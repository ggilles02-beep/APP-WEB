"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { TYPES_TACHE, estFrequence, estTypeTache, prochaineExecution } from "@/lib/taches";
import { executerTache } from "@/lib/taches-serveur";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const PAGE = "/app/parametres/societe/taches";

function lire(f: FormData) {
  const type = str(f, "type"), frequence = str(f, "frequence");
  if (!estTypeTache(type) || !estFrequence(frequence)) redirect(`${PAGE}?err=champs`);
  const heure = /^([01]\d|2[0-3]):[0-5]\d$/.test(str(f, "heure")) ? str(f, "heure") : "07:00";
  const jour = Math.min(frequence === "hebdomadaire" ? 7 : 28, Math.max(1, Math.round(Number(str(f, frequence === "hebdomadaire" ? "jourSem" : "jour"))) || 1));
  const pas = Math.min(168, Math.max(1, Math.round(Number(str(f, "pas"))) || 1));
  const params: Record<string, string> = {};
  for (const c of TYPES_TACHE[type].champs) params[c] = str(f, c).slice(0, 160);
  const nom = str(f, "nom").slice(0, 120) || TYPES_TACHE[type].label;
  if (type === "rappel" && !params.titre) redirect(`${PAGE}?err=titre`);
  if (type === "export" && !params.jeu) redirect(`${PAGE}?err=jeu`);
  return { nom, type, frequence, heure, jour, pas, params };
}
const fin = () => revalidatePath(PAGE);

export async function ajouterTache(f: FormData) {
  const { tenant, user } = await requireManager();
  const t = lire(f);
  await db.insert(schema.tachesPlanifiees).values({ tenantId: tenant.id, ...t, prochaine: prochaineExecution(t), createdBy: user.name });
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Tâche planifiée ajoutée : ${t.nom}` });
  fin(); redirect(`${PAGE}?ok=1`);
}

export async function modifierTache(f: FormData) {
  const { tenant, user } = await requireManager();
  const id = str(f, "id"), t = lire(f);
  await db.update(schema.tachesPlanifiees).set({ ...t, prochaine: prochaineExecution(t) }).where(and(eq(schema.tachesPlanifiees.id, id), eq(schema.tachesPlanifiees.tenantId, tenant.id)));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Tâche planifiée modifiée : ${t.nom}` });
  fin(); redirect(`${PAGE}?ok=1`);
}

export async function basculerTache(f: FormData) {
  const { tenant } = await requireManager();
  const id = str(f, "id");
  const t = await db.query.tachesPlanifiees.findFirst({ where: and(eq(schema.tachesPlanifiees.id, id), eq(schema.tachesPlanifiees.tenantId, tenant.id)) });
  if (t) await db.update(schema.tachesPlanifiees).set({ actif: !t.actif, prochaine: !t.actif ? prochaineExecution(t) : t.prochaine }).where(eq(schema.tachesPlanifiees.id, id));
  fin(); redirect(PAGE);
}

export async function supprimerTache(f: FormData) {
  const { tenant, user } = await requireManager();
  const id = str(f, "id");
  await db.delete(schema.tachesPlanifiees).where(and(eq(schema.tachesPlanifiees.id, id), eq(schema.tachesPlanifiees.tenantId, tenant.id)));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: "Tâche planifiée supprimée" });
  fin(); redirect(PAGE);
}

export async function executerMaintenant(f: FormData) {
  const { tenant } = await requireManager();
  const t = await db.query.tachesPlanifiees.findFirst({ where: and(eq(schema.tachesPlanifiees.id, str(f, "id")), eq(schema.tachesPlanifiees.tenantId, tenant.id)) });
  if (t) await executerTache(t, "manuel");
  fin(); redirect(`${PAGE}?lance=1`);
}
