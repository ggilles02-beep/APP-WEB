"use server";

import { and, desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { caissesFor } from "@/lib/metiers";
import { logEvent } from "@/lib/events";
import { todayParis } from "@/lib/encaissements";
import { expirerReservations, operationArrhes, prochainNumeroReservation, reservesParProduit } from "@/lib/reservations";

type Res<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const fmt = (c: number) => `${(c / 100).toFixed(2).replace(".", ",")} €`;

/** Opération de caisse d'arrhes (VA ou RA) liée à la réservation ; la journée de la caisse doit être ouverte. */
async function operationArrhesCaisse(p: { tenantId: string; settings: Parameters<typeof operationArrhes>[0]; userName: string; caisse: string; abrev: "VA" | "RA"; cents: number; reglement?: string; reservationId: string; commentaire: string }) {
  const c = caissesFor(p.settings).find((x) => x.code === p.caisse);
  if (!c) return "Caisse inconnue";
  const day = await db.query.days.findFirst({ where: and(eq(schema.days.tenantId, p.tenantId), eq(schema.days.caisseCode, c.code), eq(schema.days.status, "open")) });
  if (!day) return "La journée n'est pas ouverte sur cette caisse : ouvre-la avant de verser ou rembourser des arrhes.";
  const op = operationArrhes(p.settings, p.abrev);
  const reglement = p.reglement && op.modes.includes(p.reglement) && p.settings.paymentMethods.includes(p.reglement) ? p.reglement : op.mode;
  await db.insert(schema.operationsCaisse).values({
    tenantId: p.tenantId, dayId: day.id, caisseCode: c.code, operation: op.code, label: op.label, sens: op.sens, mode: op.mode, reglement,
    amountCents: p.cents, commentaire: p.commentaire, userName: p.userName, reservationId: p.reservationId,
  });
  return null;
}

/** Crée une réservation : le client est obligatoire ; les arrhes (facultatives) sont encaissées par une opération de caisse « Versement d'arrhes ». Aucune vente, le stock physique ne bouge pas. */
export async function creerReservation(p: {
  customerId: string | null; caisse: string; retraitLe: string; arrhesCents: number; reglement?: string; note?: string;
  lignes: { productId: string; quantity: number; netCents: number }[];
}): Promise<Res<{ id: string; number: number }>> {
  const { user, tenant, d } = await requireUser();
  if (!d.gerant && !d.action("reservationCaisse")) return { ok: false, error: "Tu n'as pas le droit de réserver des articles depuis la caisse." };
  if (!p.customerId) return { ok: false, error: "Choisis un client (Sélectionner un client) pour réserver." };
  if (!p.lignes?.length) return { ok: false, error: "Aucune ligne à réserver." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.retraitLe) || p.retraitLe < todayParis()) return { ok: false, error: "Choisis une date de retrait à partir d'aujourd'hui." };
  const client = await db.query.customers.findFirst({ where: and(eq(schema.customers.id, p.customerId), eq(schema.customers.tenantId, tenant.id)) });
  if (!client) return { ok: false, error: "Client introuvable." };
  await expirerReservations(tenant.id);
  const prods = await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenant.id), inArray(schema.products.id, p.lignes.map((l) => l.productId))) });
  const par = new Map(prods.map((x) => [x.id, x]));
  const reserves = await reservesParProduit(tenant.id);
  const lignes: schema.ResaLigne[] = [];
  let total = 0;
  for (const l of p.lignes) {
    const pr = par.get(l.productId);
    if (!pr || !(l.quantity > 0)) return { ok: false, error: "Article introuvable." };
    if (pr.stock !== null && tenant.settings.modules.stock) {
      const dispo = pr.stock - (reserves.get(pr.id) ?? 0);
      const demande = lignes.filter((x) => x.productId === pr.id).reduce((s, x) => s + x.quantity, 0) + l.quantity;
      if (demande > dispo) return { ok: false, error: `« ${pr.name} » : seulement ${String(Math.max(0, dispo)).replace(".", ",")} disponible (stock ${pr.stock}, déjà réservé ${reserves.get(pr.id) ?? 0}).` };
    }
    const brut = Math.round(pr.priceCents * l.quantity);
    const net = Math.max(0, Math.min(brut, Math.round(l.netCents)));
    lignes.push({ productId: pr.id, name: pr.name, sku: pr.sku, quantity: l.quantity, discountCents: brut - net });
    total += net;
  }
  const arrhes = Math.round(Number(p.arrhesCents) || 0);
  if (arrhes < 0 || arrhes > total) return { ok: false, error: `Les arrhes ne peuvent pas dépasser le total de la réservation (${fmt(total)}).` };
  const number = await prochainNumeroReservation(tenant.id);
  const [r] = await db.insert(schema.reservationsClients).values({
    tenantId: tenant.id, number, customerId: client.id, customerName: client.name, lines: lignes, totalCents: total,
    arrhesCents: arrhes, arrhesReglement: arrhes > 0 ? p.reglement || null : null, retraitLe: p.retraitLe, caisseCode: p.caisse,
    note: String(p.note ?? "").trim().slice(0, 200) || null, createdBy: user.name,
  }).returning({ id: schema.reservationsClients.id });
  if (arrhes > 0) {
    const err = await operationArrhesCaisse({ tenantId: tenant.id, settings: tenant.settings, userName: user.name, caisse: p.caisse, abrev: "VA", cents: arrhes, reglement: p.reglement, reservationId: r.id, commentaire: `Réservation R-${String(number).padStart(6, "0")} · ${client.name}` });
    if (err) { await db.delete(schema.reservationsClients).where(eq(schema.reservationsClients.id, r.id)); return { ok: false, error: err }; }
  }
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "reservation", message: `Réservation R-${String(number).padStart(6, "0")} (${client.name}) : ${fmt(total)}${arrhes ? `, arrhes ${fmt(arrhes)}` : ""}, retrait le ${p.retraitLe}` });
  return { ok: true, id: r.id, number };
}

export type ResaVue = { id: string; number: number; customerName: string; totalCents: number; arrhesCents: number; arrhesSort: string | null; retraitLe: string; status: string; nbLignes: number; qty: number; note: string | null };

/** Réservations à suivre : actives, et expirées dont les arrhes ne sont pas encore réglées. */
export async function listerReservations(): Promise<ResaVue[]> {
  const { tenant } = await requireUser();
  await expirerReservations(tenant.id);
  const rows = await db.query.reservationsClients.findMany({
    where: and(eq(schema.reservationsClients.tenantId, tenant.id), inArray(schema.reservationsClients.status, ["active", "expiree"])),
    orderBy: desc(schema.reservationsClients.number),
    limit: 200,
  });
  return rows
    .filter((r) => r.status === "active" || (r.arrhesCents > 0 && !r.arrhesSort))
    .map((r) => ({ id: r.id, number: r.number, customerName: r.customerName, totalCents: r.totalCents, arrhesCents: r.arrhesCents, arrhesSort: r.arrhesSort, retraitLe: r.retraitLe, status: r.status, nbLignes: r.lines.length, qty: r.lines.reduce((s, l) => s + l.quantity, 0), note: r.note }))
    .sort((a, b) => a.retraitLe.localeCompare(b.retraitLe));
}

/** Annulation (ou clôture d'une réservation expirée) : le stock est libéré ; les arrhes sont remboursées (opération RA) ou conservées. */
export async function annulerReservation(p: { id: string; caisse: string; arrhes: "rembourser" | "garder" }): Promise<Res> {
  const { user, tenant, d } = await requireUser();
  if (!d.gerant && !d.action("reservationCaisse")) return { ok: false, error: "Tu n'as pas le droit de gérer les réservations." };
  const r = await db.query.reservationsClients.findFirst({ where: and(eq(schema.reservationsClients.id, p.id), eq(schema.reservationsClients.tenantId, tenant.id)) });
  if (!r) return { ok: false, error: "Réservation introuvable." };
  if (r.status === "retiree" || r.status === "annulee") return { ok: false, error: "Cette réservation est déjà clôturée." };
  const ref = `R-${String(r.number).padStart(6, "0")}`;
  let sort: string | null = null;
  if (r.arrhesCents > 0 && !r.arrhesSort) {
    if (!d.gerant && !d.action("arrhesRembourser")) return { ok: false, error: "Tu n'as pas le droit de rembourser ou de conserver des arrhes." };
    if (p.arrhes === "rembourser") {
      const err = await operationArrhesCaisse({ tenantId: tenant.id, settings: tenant.settings, userName: user.name, caisse: p.caisse, abrev: "RA", cents: r.arrhesCents, reglement: r.arrhesReglement ?? undefined, reservationId: r.id, commentaire: `Annulation ${ref} · ${r.customerName}` });
      if (err) return { ok: false, error: err };
      sort = "remboursees";
    } else sort = "gardees";
  }
  await db.update(schema.reservationsClients).set({ status: "annulee", arrhesSort: sort ?? r.arrhesSort, updatedAt: new Date() }).where(eq(schema.reservationsClients.id, r.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "reservation", message: `Réservation ${ref} annulée (${r.customerName})${sort ? ` · arrhes ${sort === "remboursees" ? "remboursées" : "conservées"} ${fmt(r.arrhesCents)}` : ""}` });
  return { ok: true };
}

/** Réservation chargée dans la caisse pour le retrait : lignes, client et arrhes à déduire. */
export async function reservationPourRetrait(id: string): Promise<Res<{ resa: { id: string; number: number; customerId: string | null; arrhesCents: number; lines: { productId: string; quantity: number; discountCents: number }[] } }>> {
  const { tenant } = await requireUser();
  await expirerReservations(tenant.id);
  const r = await db.query.reservationsClients.findFirst({ where: and(eq(schema.reservationsClients.id, id), eq(schema.reservationsClients.tenantId, tenant.id)) });
  if (!r) return { ok: false, error: "Réservation introuvable." };
  if (r.status !== "active") return { ok: false, error: r.status === "expiree" ? "Cette réservation a expiré (date de retrait dépassée) : refais une réservation ou règle ses arrhes." : "Cette réservation est déjà clôturée." };
  return { ok: true, resa: { id: r.id, number: r.number, customerId: r.customerId, arrhesCents: r.arrhesCents, lines: r.lines.map((l) => ({ productId: l.productId, quantity: l.quantity, discountCents: l.discountCents })) } };
}
