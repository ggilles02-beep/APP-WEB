"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { recordSale } from "@/lib/sales";
import { maxRemise } from "@/lib/societe";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";

export async function createSale(
  payload: unknown,
  links?: { table?: string; rdv?: string },
): Promise<{ ok: true; id: string; number: number; change: number } | { ok: false; error: string }> {
  const { user, tenant } = await requireUser();
  try {
    const r = await recordSale(tenant.id, user.id, tenant.settings, payload, maxRemise(user.role, tenant.settings));
    // Table encaissée : elle redevient libre. Rendez-vous encaissé : marqué comme tel, avec le ticket.
    if (links?.table) await db.delete(schema.tableTickets).where(and(eq(schema.tableTickets.tenantId, tenant.id), eq(schema.tableTickets.tableCode, String(links.table))));
    if (links?.rdv) await db.update(schema.appointments).set({ status: "termine", saleId: r.id }).where(and(eq(schema.appointments.tenantId, tenant.id), eq(schema.appointments.id, String(links.rdv))));
    revalidatePath("/app");
    return { ok: true, id: r.id, number: r.number, change: r.change };
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Données invalides" };
    return { ok: false, error: e instanceof Error ? e.message : "Erreur inconnue" };
  }
}
