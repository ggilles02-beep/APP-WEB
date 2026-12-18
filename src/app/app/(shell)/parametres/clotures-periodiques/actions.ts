"use server";

import { revalidatePath } from "next/cache";
import { requireManager } from "@/lib/auth";
import { cloturerPeriode } from "@/lib/clotures-periodiques";

export async function cloturer(form: FormData): Promise<void> {
  const { tenant, user } = await requireManager();
  const type = form.get("type") === "annee" ? "annee" : "mois";
  const periode = String(form.get("periode") ?? "");
  if (!/^\d{4}(-\d{2})?$/.test(periode)) return;
  try { await cloturerPeriode(tenant.id, user, type, periode); } catch { /* refus affiché par l'état de la page */ }
  revalidatePath("/app/parametres/clotures-periodiques");
}
