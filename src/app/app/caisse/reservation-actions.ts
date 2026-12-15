"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { dureeReservation, sallesFor, toMin } from "@/lib/salle";

type Entree = { id?: string; table: string; day: string; heure: string; covers: number; nom: string; tel: string; customerId?: string | null; note: string };
type Res = { ok: true } | { ok: false; error: string };

/** Crée ou modifie la réservation d'une table (table, date, heure d'arrivée) ; refuse un créneau qui en chevauche un autre sur la même table. */
export async function enregistrerReservation(p: Entree): Promise<Res> {
  const { user, tenant } = await requireUser();
  if (!tenant.settings.modules.salle) return { ok: false, error: "Gestion des tables non activée" };
  const table = String(p.table ?? "").trim();
  if (!sallesFor(tenant.settings).some((s) => s.tables.some((t) => t.code === table))) return { ok: false, error: "Choisis une table du plan de salle" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.day)) return { ok: false, error: "Date invalide" };
  if (!/^\d\d:\d\d$/.test(p.heure)) return { ok: false, error: "Heure d'arrivée obligatoire" };
  const nom = String(p.nom ?? "").trim().slice(0, 80);
  if (!nom) return { ok: false, error: "Nom du client obligatoire" };
  const covers = Math.max(1, Math.min(99, Math.round(Number(p.covers) || 0)));
  const duree = dureeReservation(tenant.settings);
  const memes = await db.query.reservationsTables.findMany({ where: and(eq(schema.reservationsTables.tenantId, tenant.id), eq(schema.reservationsTables.tableCode, table), eq(schema.reservationsTables.day, p.day), eq(schema.reservationsTables.status, "prevue")) });
  const conflit = memes.find((r) => r.id !== p.id && Math.abs(toMin(r.heure) - toMin(p.heure)) < duree);
  if (conflit) return { ok: false, error: `Table ${table} déjà réservée à ${conflit.heure} (${conflit.nom}) : un repas dure ${duree} min` };
  let customerId: string | null = null;
  if (p.customerId) { const c = await db.query.customers.findFirst({ where: and(eq(schema.customers.tenantId, tenant.id), eq(schema.customers.id, p.customerId)) }); customerId = c?.id ?? null; }
  const data = { tableCode: table, day: p.day, heure: p.heure, covers, nom, telephone: String(p.tel ?? "").trim().slice(0, 30), customerId, note: String(p.note ?? "").trim().slice(0, 300) };
  if (p.id) await db.update(schema.reservationsTables).set(data).where(and(eq(schema.reservationsTables.id, p.id), eq(schema.reservationsTables.tenantId, tenant.id)));
  else await db.insert(schema.reservationsTables).values({ ...data, tenantId: tenant.id, createdBy: user.name });
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "vente", message: `Réservation table ${table} le ${p.day} à ${p.heure} (${nom}, ${covers} couverts)` });
  revalidatePath("/app/caisse/salle");
  return { ok: true };
}

export async function annulerReservation(id: string): Promise<Res> {
  const { user, tenant } = await requireUser();
  const r = await db.query.reservationsTables.findFirst({ where: and(eq(schema.reservationsTables.id, id), eq(schema.reservationsTables.tenantId, tenant.id)) });
  if (!r) return { ok: false, error: "Réservation introuvable" };
  await db.update(schema.reservationsTables).set({ status: "annulee" }).where(eq(schema.reservationsTables.id, r.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "vente", message: `Réservation annulée : table ${r.tableCode} le ${r.day} à ${r.heure} (${r.nom})` });
  revalidatePath("/app/caisse/salle");
  return { ok: true };
}

/** Arrivée du client : la réservation devient le ticket de la table (couverts et client repris). */
export async function arriveeReservation(id: string): Promise<{ ok: true; table: string } | { ok: false; error: string }> {
  const { user, tenant } = await requireUser();
  const r = await db.query.reservationsTables.findFirst({ where: and(eq(schema.reservationsTables.id, id), eq(schema.reservationsTables.tenantId, tenant.id)) });
  if (!r || r.status !== "prevue") return { ok: false, error: "Réservation introuvable ou déjà traitée" };
  const occ = await db.query.tableTickets.findFirst({ where: and(eq(schema.tableTickets.tenantId, tenant.id), eq(schema.tableTickets.tableCode, r.tableCode)) });
  if (occ) return { ok: false, error: `La table ${r.tableCode} est encore occupée : transfère ou encaisse son ticket avant l'arrivée` };
  await db.insert(schema.tableTickets).values({ tenantId: tenant.id, tableCode: r.tableCode, covers: r.covers, customerId: r.customerId, openedBy: user.name, extra: { service: "Sur place", reservation: r.nom } });
  await db.update(schema.reservationsTables).set({ status: "arrivee" }).where(eq(schema.reservationsTables.id, r.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "vente", message: `Arrivée de ${r.nom} : table ${r.tableCode} ouverte (${r.covers} couverts)` });
  revalidatePath("/app/caisse/salle");
  return { ok: true, table: r.tableCode };
}
