"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireManager } from "@/lib/auth";
import { db, schema } from "@/db";
import { logEvent } from "@/lib/events";
import { JEUX, csvJeu, ecrireEchange, supprimerEchange } from "@/lib/echanges-serveur";
import { prochaineExecution } from "@/lib/taches";

const PAGE = "/app/parametres/societe/echanges";
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function exporterMaintenant(f: FormData) {
  const { tenant, user } = await requireManager();
  const jeu = str(f, "jeu");
  if (!JEUX.some((j) => j.nom === jeu)) redirect(`${PAGE}?err=jeu`);
  let nom = "";
  try { const r = await csvJeu(tenant.id, jeu); nom = await ecrireEchange(tenant.id, jeu, r.csv); } catch (e) { redirect(`${PAGE}?err=${encodeURIComponent((e as Error).message)}`); }
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "export", message: `Échange de données : ${nom}` });
  revalidatePath(PAGE); redirect(`${PAGE}?ok=1`);
}

export async function programmerExport(f: FormData) {
  const { tenant, user } = await requireManager();
  const jeu = str(f, "jeu"), frequence = ["quotidienne", "hebdomadaire", "mensuelle"].includes(str(f, "frequence")) ? str(f, "frequence") : "quotidienne";
  const j = JEUX.find((x) => x.nom === jeu);
  if (!j) redirect(`${PAGE}?err=jeu`);
  const heure = /^([01]\d|2[0-3]):[0-5]\d$/.test(str(f, "heure")) ? str(f, "heure") : "06:00";
  const t = { frequence, heure, jour: 1, pas: 1 };
  await db.insert(schema.tachesPlanifiees).values({ tenantId: tenant.id, nom: `Export ${j.label}`, type: "export", params: { jeu }, ...t, prochaine: prochaineExecution(t), createdBy: user.name });
  revalidatePath(PAGE); redirect(`${PAGE}?ok=1`);
}

export async function supprimerFichier(f: FormData) {
  const { tenant } = await requireManager();
  await supprimerEchange(tenant.id, str(f, "nom"));
  revalidatePath(PAGE); redirect(PAGE);
}
