"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { recordSale } from "@/lib/sales";
import { maxRemise } from "@/lib/societe";

export async function createSale(
  payload: unknown,
): Promise<{ ok: true; id: string; number: number; change: number } | { ok: false; error: string }> {
  const { user, tenant } = await requireUser();
  try {
    const r = await recordSale(tenant.id, user.id, tenant.settings, payload, maxRemise(user.role, tenant.settings));
    revalidatePath("/app");
    return { ok: true, id: r.id, number: r.number, change: r.change };
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Données invalides" };
    return { ok: false, error: e instanceof Error ? e.message : "Erreur inconnue" };
  }
}
