"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { recordSale } from "@/lib/sales";
import bcrypt from "bcryptjs";
import { droitsDe, remiseMaxDe } from "@/lib/droits";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";

export async function createSale(
  payload: unknown,
  links?: { table?: string; rdv?: string },
): Promise<{ ok: true; id: string; number: number; change: number } | { ok: false; error: string }> {
  const { user, tenant, d } = await requireUser();
  try {
    const r = await recordSale(tenant.id, user.id, tenant.settings, payload, remiseMaxDe(d));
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

/** Vérifie l'accord d'un responsable ou d'un gérant pour une remise au-delà de la limite du vendeur (seuils de la fiche caisse). */
export async function verifierAccordRemise(email: string, password: string, pct: number, niveau: "responsable" | "gerant"): Promise<{ ok: true; nom: string } | { ok: false; error: string }> {
  const { user, tenant } = await requireUser();
  const u = await db.query.users.findFirst({ where: and(eq(schema.users.tenantId, tenant.id), eq(schema.users.email, String(email).toLowerCase().trim()), eq(schema.users.active, true)) });
  if (!u || !(await bcrypt.compare(String(password), u.passwordHash))) return { ok: false, error: "Identifiant ou mot de passe incorrect." };
  if (u.id === user.id) return { ok: false, error: "L'accord doit venir d'une autre personne que le vendeur." };
  const dr = droitsDe({ id: u.id, role: u.role }, tenant.settings, tenant.metier);
  const ok = niveau === "gerant" ? dr.gerant : remiseMaxDe(dr) >= pct;
  if (!ok) return { ok: false, error: `${u.name} n'a pas le droit d'accorder cette remise (${niveau === "gerant" ? "gérant" : "responsable"} demandé).` };
  return { ok: true, nom: u.name };
}
