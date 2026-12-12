"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { prochaineExecution } from "@/lib/taches";

const PAGE = "/app/parametres/societe/liaisons";
/** Programme l'export mensuel des écritures (le 2 de chaque mois, mois précédent). */
export async function programmerEcritures() {
  const { tenant, user } = await requireManager();
  const deja = await db.query.tachesPlanifiees.findFirst({ where: and(eq(schema.tachesPlanifiees.tenantId, tenant.id), eq(schema.tachesPlanifiees.type, "ecritures")) });
  if (!deja) {
    const t = { frequence: "mensuelle", heure: "06:00", jour: 2, pas: 1 };
    await db.insert(schema.tachesPlanifiees).values({ tenantId: tenant.id, nom: "Écritures comptables mensuelles", type: "ecritures", params: {}, ...t, prochaine: prochaineExecution(t), createdBy: user.name });
  }
  revalidatePath(PAGE); redirect(`${PAGE}?ok=1`);
}
