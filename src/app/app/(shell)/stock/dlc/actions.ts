"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { DELAIS_ALERTE, majDlcLigne } from "@/lib/dlc";

/** Enregistre les dates de péremption modifiées (champs dlc_<réception>_<ligne>). */
export async function enregistrerDlc(f: FormData) {
  const { user, tenant } = await requireManager();
  let n = 0;
  for (const [k, v] of f.entries()) {
    const m = /^dlc_([0-9a-f-]{36})_(\d+)$/.exec(k);
    if (!m || String(f.get(`orig_${m[1]}_${m[2]}`) ?? "") === String(v)) continue;
    if (await majDlcLigne(tenant.id, m[1], Number(m[2]), String(v))) n++;
  }
  if (n) await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "stock", message: `Dates de péremption modifiées (${n} lot(s))` });
  revalidatePath("/app/stock/dlc");
  redirect(`/app/stock/dlc?${String(f.get("retour") ?? "")}&ok=${n}`);
}

/** Délai d'alerte avant la date de fin : 10, 5 ou 1 jour. */
export async function reglerAlerteDlc(f: FormData) {
  const { user, tenant } = await requireManager();
  const v = Number(f.get("jours"));
  if (!DELAIS_ALERTE.includes(v)) redirect("/app/stock/dlc");
  const s = structuredClone(tenant.settings);
  s.company ??= {};
  s.company.alerteDlcJours = v;
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Alerte de péremption : ${v} jour(s) avant` });
  revalidatePath("/app", "layout");
  redirect("/app/stock/dlc");
}
