"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import type { ReglagesPromo } from "@/lib/promotions";

/** Paramètres › Commercial › Promotions. */
export async function enregistrerReglagesPromo(f: FormData) {
  const { user, tenant, ecrire } = await requireManager();
  if (!ecrire) redirect("/app/parametres/promotions?lecture=1");
  const on = (k: string) => f.get(k) === "on";
  const r: ReglagesPromo = {
    actif: on("actif"), cumul: on("cumul"), remiseManuelle: on("remiseManuelle"), ticketDetail: on("ticketDetail"), ticketEconomie: on("ticketEconomie"),
    fideles: f.get("fideles") === "points" ? "points" : "carte", etiquettesPromo: on("etiquettesPromo"),
  };
  const s = structuredClone(tenant.settings);
  s.company = { ...(s.company ?? {}), promotions: r };
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: "Paramètres modifiés : Promotions" });
  revalidatePath("/app", "layout");
  redirect("/app/parametres/promotions?ok=1");
}
