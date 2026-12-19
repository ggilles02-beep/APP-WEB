"use server";

import { jourLocal } from "@/lib/fuseau";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager, requireUser } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { baseTicket, lirePlan } from "@/lib/addition-serveur";
import { sallesFor, toMin, type Salle } from "@/lib/salle";

type TablePayload = { table: string; covers?: number | null; lines: { productId: string; quantity: number; discountCents: number; note?: string; opts?: string; supp?: number; env?: number; tenv?: number[]; tl?: number; tg?: Record<string, number>; orig?: string }[]; discountCents: number; customerId: string | null; extra: Record<string, string> };

/** Total TTC d'un ticket de table, recalculé côté serveur avec les prix en vigueur. */
async function totalOf(tenantId: string, p: TablePayload) {
  const ids = [...new Set(p.lines.map((l) => l.productId))];
  const prods = ids.length ? await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenantId), inArray(schema.products.id, ids)), columns: { id: true, priceCents: true } }) : [];
  const price = new Map(prods.map((x) => [x.id, x.priceCents]));
  const brut = p.lines.reduce((s, l) => s + Math.round(((price.get(l.productId) ?? 0) + (l.supp ?? 0)) * l.quantity) - (l.discountCents || 0), 0);
  return Math.max(0, brut - (p.discountCents || 0));
}

/** Enregistre le ticket en cours d'une table (ou libère la table si le ticket est vide). */
export async function saveTableTicket(p: TablePayload): Promise<{ ok: true } | { ok: false; error: string }> {
  const { user, tenant } = await requireUser();
  const code = String(p.table ?? "").trim().slice(0, 20);
  if (!code) return { ok: false, error: "Table inconnue" };
  const lines = (p.lines ?? []).filter((l) => l.productId && l.quantity).map((l) => ({ ...(l.orig ? { orig: String(l.orig).slice(0, 20) } : {}), productId: l.productId, quantity: Number(l.quantity), discountCents: Math.max(0, Math.round(Number(l.discountCents) || 0)), ...(l.note ? { note: String(l.note).slice(0, 200) } : {}), ...(l.opts ? { opts: String(l.opts).slice(0, 300) } : {}), ...(l.supp ? { supp: Math.max(0, Math.round(Number(l.supp) || 0)) } : {}), ...(l.env ? { env: Math.max(0, Number(l.env) || 0) } : {}), ...(Array.isArray(l.tenv) && l.tenv.length ? { tenv: l.tenv.map((t) => Math.round(Number(t))).filter((t) => t >= 1 && t <= 4) } : {}), ...(Number(l.tl) >= 1 && Number(l.tl) <= 4 ? { tl: Math.round(Number(l.tl)) } : {}), ...(l.tg && typeof l.tg === "object" ? { tg: Object.fromEntries(Object.entries(l.tg).slice(0, 12).map(([k, t]) => [k.slice(0, 60), Math.round(Number(t))]).filter(([, t]) => (t as number) >= 1 && (t as number) <= 4)) } : {}) }));
  const where = and(eq(schema.tableTickets.tenantId, tenant.id), eq(schema.tableTickets.tableCode, code));
  if (!lines.length) {
    await db.delete(schema.tableTickets).where(where);
  } else {
    const extra = Object.fromEntries(Object.entries(p.extra ?? {}).filter(([k, v]) => typeof v === "string" && v && k !== "table").map(([k, v]) => [k, v.slice(0, 120)]));
    const data = { lines, discountCents: Math.max(0, Math.round(p.discountCents || 0)), customerId: p.customerId || null, extra, covers: p.covers ?? null, totalCents: await totalOf(tenant.id, { ...p, lines }), updatedAt: new Date() };
    const cur = await db.query.tableTickets.findFirst({ where });
    // Addition séparée : une table dont une part est déjà réglée ne se modifie plus ; sinon le plan tombe si la commande change.
    const planCur = lirePlan(cur);
    delete (data.extra as Record<string, string>).plan;
    if (cur) for (const [k, v] of Object.entries(cur.extra)) if (k.startsWith("fus_") || k.startsWith("remise_")) (data.extra as Record<string, string>)[k] = v;
    if (cur && planCur) {
      const meme = baseTicket({ lines: data.lines as typeof cur.lines, discountCents: data.discountCents }) === planCur.base;
      if (meme) { (data.extra as Record<string, string>).plan = cur.extra.plan; if (planCur.parts.some((x) => x.saleId)) data.totalCents = planCur.parts.filter((x) => !x.saleId).reduce((a, x) => a + x.amountCents, 0); }
      else if (planCur.parts.some((x) => x.saleId)) return { ok: false, error: "Une part de cette table est déjà réglée : la commande ne peut plus changer. Règle les autres parts." };
    }
    if (cur) await db.update(schema.tableTickets).set(data).where(eq(schema.tableTickets.id, cur.id));
    else await db.insert(schema.tableTickets).values({ ...data, tenantId: tenant.id, tableCode: code, openedBy: user.name });
  }
  revalidatePath("/app/caisse/salle");
  return { ok: true };
}

/** Ouvre une table libre (nombre de couverts) puis va sur l'écran de vente. */
export async function ouvrirTable(f: FormData) {
  const { user, tenant } = await requireUser();
  const code = String(f.get("table") ?? "").trim();
  const covers = Math.max(0, Math.min(99, Number(f.get("covers")) || 0)) || null;
  const where = and(eq(schema.tableTickets.tenantId, tenant.id), eq(schema.tableTickets.tableCode, code));
  if (code && covers && !(await db.query.tableTickets.findFirst({ where }))) {
    // Table ouverte sans article : un ticket vide garde les couverts jusqu'à la première commande.
    await db.insert(schema.tableTickets).values({ tenantId: tenant.id, tableCode: code, covers, openedBy: user.name, extra: { service: "Sur place" } });
  }
  redirect(`/app/caisse?table=${encodeURIComponent(code)}`);
}

/** Transfère le ticket d'une table vers une autre ; si la table d'arrivée est occupée, les deux tickets sont fusionnés. */
export async function transfererTable(from: string, to: string): Promise<{ ok: true; merged: boolean } | { ok: false; error: string }> {
  const { user, tenant } = await requireUser();
  if (!from || !to || from === to) return { ok: false, error: "Choisis deux tables différentes" };
  const src = await db.query.tableTickets.findFirst({ where: and(eq(schema.tableTickets.tenantId, tenant.id), eq(schema.tableTickets.tableCode, from)) });
  if (!src) return { ok: false, error: `La table ${from} est libre` };
  const dst = await db.query.tableTickets.findFirst({ where: and(eq(schema.tableTickets.tenantId, tenant.id), eq(schema.tableTickets.tableCode, to)) });
  if (!dst) {
    await db.update(schema.tableTickets).set({ tableCode: to, updatedAt: new Date() }).where(eq(schema.tableTickets.id, src.id));
  } else {
    // Les lignes de la table d'origine sont repérées (orig) pour pouvoir séparer les tables fusionnées ensuite.
    if (lirePlan(src)?.parts.some((x) => x.saleId) || lirePlan(dst)?.parts.some((x) => x.saleId)) return { ok: false, error: "Une part de l'une des tables est déjà réglée : la fusion est impossible." };
    const lines = [...dst.lines.map((l) => (l.orig ? l : { ...l, orig: to })), ...src.lines.map((l) => (l.orig ? l : { ...l, orig: from }))];
    const { plan: _a, ...exSrc } = src.extra; const { plan: _b, ...exDst } = dst.extra; void _a; void _b;
    const payload = { table: to, lines, discountCents: dst.discountCents + src.discountCents, customerId: dst.customerId ?? src.customerId, extra: { ...exSrc, ...exDst, [`fus_${from}`]: String(src.covers ?? 0), [`remise_${from}`]: String(src.discountCents) } };
    await db.update(schema.tableTickets).set({ lines, extra: payload.extra, discountCents: payload.discountCents, customerId: payload.customerId, covers: (dst.covers ?? 0) + (src.covers ?? 0) || null, totalCents: await totalOf(tenant.id, payload), updatedAt: new Date() }).where(eq(schema.tableTickets.id, dst.id));
    await db.delete(schema.tableTickets).where(eq(schema.tableTickets.id, src.id));
  }
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "vente", message: dst ? `Tables ${from} et ${to} fusionnées` : `Table ${from} transférée en ${to}` });
  revalidatePath("/app/caisse/salle");
  return { ok: true, merged: !!dst };
}

/** Sépare à nouveau des tables fusionnées : les lignes venues de `origine` retournent sur cette table (qui doit être libre). */
export async function separerTables(table: string, origine: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const { user, tenant } = await requireUser();
  const t = await db.query.tableTickets.findFirst({ where: and(eq(schema.tableTickets.tenantId, tenant.id), eq(schema.tableTickets.tableCode, table)) });
  if (!t) return { ok: false, error: `La table ${table} est libre.` };
  if (!origine || origine === table) return { ok: false, error: "Choisis la table à séparer." };
  if (lirePlan(t)?.parts.some((x) => x.saleId)) return { ok: false, error: "Une part est déjà réglée : la séparation est impossible." };
  if (await db.query.tableTickets.findFirst({ where: and(eq(schema.tableTickets.tenantId, tenant.id), eq(schema.tableTickets.tableCode, origine)) })) return { ok: false, error: `La table ${origine} est occupée : libère-la d'abord.` };
  const retour = t.lines.filter((l) => l.orig === origine).map(({ orig, ...l }) => { void orig; return l; });
  const reste = t.lines.filter((l) => l.orig !== origine);
  if (!retour.length) return { ok: false, error: `Aucune ligne de la table ${origine} dans cette table.` };
  if (!reste.length) return { ok: false, error: "Toutes les lignes viennent de cette table : rien à séparer." };
  const couverts = Number(t.extra[`fus_${origine}`]) || 0;
  const remiseO = Math.min(t.discountCents, Number(t.extra[`remise_${origine}`]) || 0);
  const { [`fus_${origine}`]: _f, [`remise_${origine}`]: _r, plan: _p, ...extra } = t.extra; void _f; void _r; void _p;
  const base = { table, lines: reste, discountCents: t.discountCents - remiseO, customerId: t.customerId, extra };
  await db.update(schema.tableTickets).set({ lines: reste, extra, discountCents: base.discountCents, covers: Math.max(0, (t.covers ?? 0) - couverts) || null, totalCents: await totalOf(tenant.id, base), updatedAt: new Date() }).where(eq(schema.tableTickets.id, t.id));
  const nouv = { table: origine, lines: retour, discountCents: remiseO, customerId: null, extra: { service: t.extra.service ?? "Sur place" } };
  await db.insert(schema.tableTickets).values({ tenantId: tenant.id, tableCode: origine, lines: retour, discountCents: remiseO, customerId: null, extra: nouv.extra, covers: couverts || null, totalCents: await totalOf(tenant.id, nouv), openedBy: user.name });
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "vente", message: `Tables séparées : les lignes de la table ${origine} reviennent sur la table ${origine}, la table ${table} garde les siennes` });
  revalidatePath("/app/caisse/salle");
  return { ok: true };
}

/** Plan de salle : salles et tables (gérant). */
export async function saveSalles(f: FormData) {
  const { user, tenant } = await requireManager();
  const salles: Salle[] = [];
  const seen = new Set<string>();
  for (const idx of f.getAll("s_idx").map(String)) {
    const nom = String(f.get(`s${idx}_nom`) ?? "").trim().slice(0, 40);
    if (!nom) continue;
    const codes = f.getAll(`s${idx}_t`).map((x) => String(x).trim().toUpperCase().slice(0, 12));
    const places = f.getAll(`s${idx}_p`).map((x) => Math.max(1, Math.min(40, Number(x) || 2)));
    const tables = codes.map((code, i) => ({ code, places: places[i] ?? 2 })).filter((x) => x.code && !seen.has(x.code) && seen.add(x.code));
    salles.push({ code: nom.toUpperCase().replace(/[^A-Z0-9]+/g, "_").slice(0, 16) || `S${idx}`, nom, tables });
  }
  const s = structuredClone(tenant.settings);
  s.salles = salles;
  s.reservationDuree = Math.max(30, Math.min(360, Math.round(Number(f.get("duree")) || 90)));
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Plan de salle : ${salles.length} salle(s), ${salles.reduce((n, x) => n + x.tables.length, 0)} table(s)` });
  revalidatePath("/app", "layout");
  redirect("/app/parametres/salles?ok=1");
}

// ---------------- Planning ----------------
const day = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : jourLocal());

export async function saveRdv(f: FormData) {
  const { user, tenant } = await requireUser();
  const id = String(f.get("id") ?? "");
  const start = String(f.get("start") ?? "");
  if (!/^\d\d:\d\d$/.test(start)) redirect(`/app/caisse/planning?jour=${day(f.get("day"))}&err=heure`);
  const productId = String(f.get("productId") ?? "") || null;
  const prod = productId ? await db.query.products.findFirst({ where: and(eq(schema.products.tenantId, tenant.id), eq(schema.products.id, productId)) }) : undefined;
  const customerId = String(f.get("customerId") ?? "") || null;
  const cust = customerId ? await db.query.customers.findFirst({ where: and(eq(schema.customers.tenantId, tenant.id), eq(schema.customers.id, customerId)) }) : undefined;
  const data = {
    day: day(f.get("day")), start, durationMin: Math.max(5, Math.min(600, Number(f.get("duration")) || 30)),
    prestataire: String(f.get("prestataire") ?? "").slice(0, 80), customerId: cust?.id ?? null,
    customerName: cust?.name ?? String(f.get("customerName") ?? "").trim().slice(0, 80), productId: prod?.id ?? null,
    prestation: prod?.name ?? String(f.get("prestation") ?? "").trim().slice(0, 120), note: String(f.get("note") ?? "").slice(0, 300),
  };
  if (toMin(start) + data.durationMin > 24 * 60) redirect(`/app/caisse/planning?jour=${data.day}&err=heure`);
  if (id) await db.update(schema.appointments).set(data).where(and(eq(schema.appointments.id, id), eq(schema.appointments.tenantId, tenant.id)));
  else await db.insert(schema.appointments).values({ ...data, tenantId: tenant.id, createdBy: user.name });
  revalidatePath("/app/caisse/planning");
  redirect(`/app/caisse/planning?jour=${data.day}&vue=${String(f.get("vue") ?? "jour")}&ok=1`);
}

export async function statutRdv(f: FormData) {
  const { tenant } = await requireUser();
  const id = String(f.get("id") ?? "");
  const statut = String(f.get("statut") ?? "");
  const rdv = await db.query.appointments.findFirst({ where: and(eq(schema.appointments.id, id), eq(schema.appointments.tenantId, tenant.id)) });
  if (rdv && ["prevu", "arrive", "absent", "annule"].includes(statut) && rdv.status !== "termine") {
    await db.update(schema.appointments).set({ status: statut }).where(eq(schema.appointments.id, id));
  }
  if (rdv && statut === "supprimer" && rdv.status !== "termine") await db.delete(schema.appointments).where(eq(schema.appointments.id, id));
  revalidatePath("/app/caisse/planning");
  redirect(`/app/caisse/planning?jour=${rdv?.day ?? day("")}&vue=${String(f.get("vue") ?? "jour")}`);
}

export async function savePlanningConf(f: FormData) {
  const { tenant } = await requireManager();
  const s = structuredClone(tenant.settings);
  s.planning = { debut: String(f.get("debut") ?? "08:00"), fin: String(f.get("fin") ?? "20:00"), pas: Number(f.get("pas")) || 30 };
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  revalidatePath("/app", "layout");
  redirect("/app/parametres/salles?ok=1#planning");
}
