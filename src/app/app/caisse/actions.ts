"use server";
import { FUSEAU } from "@/lib/fuseau";

import { FUSEAU, jourLocal } from "@/lib/fuseau";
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
  links?: { table?: string; partie?: number; rdv?: string; devis?: string; facture?: boolean; pourboire?: { amountCents: number; method: string } },
): Promise<{ ok: true; id: string; number: number; change: number } | { ok: false; error: string }> {
  const { user, tenant, d } = await requireUser();
  try {
    // Part d'une addition séparée : le ticket doit reprendre EXACTEMENT les lignes de la part prévue au plan de la table (relu en base).
    let tableParts: { ticket: typeof schema.tableTickets.$inferSelect; plan: import("@/lib/addition-parts").Plan; k: number } | null = null;
    if (links?.partie !== undefined) {
      const { baseTicket, lirePlan } = await import("@/lib/addition-serveur");
      if (tenant.metier !== "restauration" || !links.table) return { ok: false, error: "Part d'addition non valable." };
      const ticket = await db.query.tableTickets.findFirst({ where: and(eq(schema.tableTickets.tenantId, tenant.id), eq(schema.tableTickets.tableCode, String(links.table))) });
      const plan = lirePlan(ticket);
      const k = Math.round(Number(links.partie));
      if (!ticket || !plan || plan.base !== baseTicket(ticket)) return { ok: false, error: "Le plan de parts n'est plus valable (la commande a changé). Reprends la séparation de l'addition." };
      const part = plan.parts[k];
      if (!part) return { ok: false, error: "Part inconnue." };
      if (part.saleId) return { ok: false, error: "Cette part est déjà encaissée." };
      const lg = ((payload as { lines?: { productId: string; quantity: number; partTotalCents?: number }[] } | null)?.lines ?? []);
      const memes = lg.length === part.lines.length && lg.every((l, i) => l.productId === part.lines[i].productId && Math.abs(l.quantity - part.lines[i].qty) < 1e-9 && l.partTotalCents === part.lines[i].totalCents);
      if (!memes) return { ok: false, error: "Les lignes du ticket ne correspondent pas à la part prévue." };
      tableParts = { ticket, plan, k };
    }
    const r = await recordSale(tenant.id, user.id, tenant.settings, payload, remiseMaxDe(d), !!tableParts);
    if (tableParts) {
      // Part réglée : elle est marquée au plan ; la table redevient libre quand toutes les parts sont réglées.
      const { plan, ticket, k } = tableParts;
      plan.parts[k] = { ...plan.parts[k], saleId: r.id, saleNumber: r.number };
      const reste = plan.parts.filter((x) => !x.saleId).reduce((a, x) => a + x.amountCents, 0);
      if (plan.parts.every((x) => x.saleId)) await db.delete(schema.tableTickets).where(eq(schema.tableTickets.id, ticket.id));
      else await db.update(schema.tableTickets).set({ extra: { ...ticket.extra, plan: JSON.stringify(plan) }, totalCents: reste, updatedAt: new Date() }).where(eq(schema.tableTickets.id, ticket.id));
    }
    // Table encaissée : elle redevient libre. Rendez-vous encaissé : marqué comme tel, avec le ticket.
    if (links?.table && !tableParts) await db.delete(schema.tableTickets).where(and(eq(schema.tableTickets.tenantId, tenant.id), eq(schema.tableTickets.tableCode, String(links.table))));
    if (links?.rdv) await db.update(schema.appointments).set({ status: "termine", saleId: r.id }).where(and(eq(schema.appointments.tenantId, tenant.id), eq(schema.appointments.id, String(links.rdv))));
    // Devis transformé en vente : il passe à « Transformé en vente » (le ticket seul compte dans le CA et le stock).
    if (links?.devis && /^[0-9a-f-]{36}$/i.test(links.devis)) {
      const dv = await db.query.salesDocs.findFirst({ where: and(eq(schema.salesDocs.id, links.devis), eq(schema.salesDocs.tenantId, tenant.id), eq(schema.salesDocs.type, "devis")) });
      if (dv) await db.update(schema.salesDocs).set({ status: links.facture ? "facture" : "vendu", infos: { ...dv.infos, ticketId: r.id }, updatedAt: new Date() }).where(eq(schema.salesDocs.id, dv.id));
    }
    // Pourboire : enregistré à part, hors ticket, hors TVA, hors empreinte (le ticket et la chaîne NF525 ne le contiennent pas).
    const pb = links?.pourboire;
    if (pb && Number.isInteger(pb.amountCents) && pb.amountCents > 0 && pb.amountCents <= 1000000 && (pb.method === "carte" || pb.method === "especes")) {
      const vente = await db.query.sales.findFirst({ where: and(eq(schema.sales.id, r.id), eq(schema.sales.tenantId, tenant.id)) });
      const ex = (payload as { extra?: { vendeur?: string } } | null)?.extra;
      const serveur = ex?.vendeur && /^[0-9a-f-]{36}$/i.test(ex.vendeur) ? await db.query.users.findFirst({ where: and(eq(schema.users.id, ex.vendeur), eq(schema.users.tenantId, tenant.id)) }) : null;
      const jour = vente?.dayId ? await db.query.days.findFirst({ where: eq(schema.days.id, vente.dayId) }) : null;
      await db.insert(schema.pourboires).values({ tenantId: tenant.id, saleId: r.id, dayId: vente?.dayId ?? null, workDate: jour?.workDate ?? jourLocal(), caisseCode: jour?.caisseCode ?? "", userId: (serveur ?? user).id, userName: (serveur ?? user).name, method: pb.method, amountCents: pb.amountCents });
    }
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


/** Devis A4 établi depuis la caisse (GYL 16 déc.) : pièce « devis » du négoce, avec sa propre numérotation ; ce n'est pas une vente (ni CA, ni stock). */
export async function creerDevisCaisse(p: { customerId: string | null; lignes: { productId: string; quantity: number; netCents: number }[] }): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const { user, tenant, d } = await requireUser();
  if (!d.gerant && !d.action("devisCaisse")) return { ok: false, error: "Tu n'as pas le droit d'établir un devis depuis la caisse." };
  if (!p.customerId) return { ok: false, error: "Choisis un client (Sélectionner un client) pour établir le devis A4." };
  if (!p.lignes?.length) return { ok: false, error: "Aucune ligne." };
  const client = await db.query.customers.findFirst({ where: and(eq(schema.customers.id, p.customerId), eq(schema.customers.tenantId, tenant.id)) });
  if (!client) return { ok: false, error: "Client introuvable." };
  const prods = await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenant.id)) });
  const par = new Map(prods.map((x) => [x.id, x]));
  const { creerDoc, plusJours } = await import("@/lib/negoce-serveur");
  const { currentPoste } = await import("@/lib/poste");
  const { caissesFor } = await import("@/lib/metiers");
  const { reglage } = await import("@/lib/reglages-caisse");
  const { logEvent } = await import("@/lib/events");
  const poste = await currentPoste(tenant.settings);
  const caisse = caissesFor(tenant.settings).find((c) => c.code === poste?.caisseCode) ?? caissesFor(tenant.settings)[0];
  const jours = Math.max(0, Math.min(365, Number(reglage<number>(caisse?.prefs, "devValidite")) || 30));
  const lines = [];
  for (const l of p.lignes) {
    const pr = par.get(l.productId);
    if (!pr || !(l.quantity > 0)) return { ok: false, error: "Article introuvable." };
    const brut = pr.priceCents * l.quantity;
    const ht = Math.round(pr.priceCents / (1 + pr.vatRate / 10000));
    lines.push({ productId: pr.id, name: pr.name, sku: pr.sku, qty: l.quantity, priceCents: ht, vatRate: pr.vatRate, remisePct: brut > 0 ? Math.max(0, Math.round((1 - Math.max(0, l.netCents) / brut) * 1000000) / 10000) : 0 });
  }
  const date = new Date().toLocaleDateString("fr-CA", { timeZone: FUSEAU });
  const doc = await creerDoc({ tenantId: tenant.id, user, type: "devis", customerId: client.id, customerName: client.name, date, dueDate: plusJours(date, jours), lines, stock: false, note: "Devis établi depuis la caisse", infos: { caisse: caisse?.label ?? "", origine: "caisse" } });
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "devis", message: `Devis A4 n° ${doc.number} établi depuis la caisse (${client.name})` });
  return { ok: true, id: doc.id };
}
