"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { baseTicket, lirePlan } from "@/lib/addition-serveur";
import { logEvent } from "@/lib/events";
import { reglagesPromo } from "@/lib/promotions";
import { chargerPromos } from "@/lib/promotions-serveur";
import { controlerParts, lignesNettes, montantsDepuisPourcents, montantsEgaux, partsParLignes, partsParMontants, type NetLine, type Part, type Plan } from "@/lib/addition-parts";

async function chargerTable(tenantId: string, code: string) {
  const t = await db.query.tableTickets.findFirst({ where: and(eq(schema.tableTickets.tenantId, tenantId), eq(schema.tableTickets.tableCode, code)) });
  if (!t) return { t: null, net: [] as NetLine[] };
  const ids = [...new Set(t.lines.map((l) => l.productId))];
  const prods = ids.length ? await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenantId), inArray(schema.products.id, ids)) }) : [];
  const P = new Map(prods.map((p) => [p.id, { name: p.name, priceCents: p.priceCents, vatRate: p.vatRate }]));
  return { t, net: lignesNettes(t.lines, P, t.discountCents) };
}

export type Addition = { table: string; covers: number | null; totalCents: number; net: NetLine[]; plan: Plan | null; planValide: boolean; reste: number };

/** Addition d'une table avec son plan de parts (s'il existe et reste valable). */
export async function lireAddition(table: string): Promise<{ ok: true; a: Addition } | { ok: false; error: string }> {
  const { tenant } = await requireUser();
  const { t, net } = await chargerTable(tenant.id, String(table));
  if (!t || !t.lines.length) return { ok: false, error: `La table ${table} est libre.` };
  const plan = lirePlan(t);
  const valide = !!plan && plan.base === (baseTicket(t));
  const total = net.reduce((s, l) => s + l.totalCents, 0);
  return { ok: true, a: { table: t.tableCode, covers: t.covers, totalCents: total, net, plan: valide ? plan : null, planValide: valide, reste: valide ? plan!.parts.filter((p) => !p.saleId).reduce((s, p) => s + p.amountCents, 0) : total } };
}

export type ParamsParts =
  | { mode: "convives"; poids: number[][]; partage: boolean[] }
  | { mode: "egal"; n: number }
  | { mode: "montants"; montants: number[] }
  | { mode: "pourcents"; pourcents: number[] };

/** Établit (ou refait) le plan de parts d'une table. Impossible une fois qu'une part est encaissée. */
export async function definirParts(table: string, p: ParamsParts): Promise<{ ok: true } | { ok: false; error: string }> {
  const { user, tenant } = await requireUser();
  if (tenant.metier !== "restauration") return { ok: false, error: "La séparation de l'addition est réservée à la restauration." };
  const { t, net } = await chargerTable(tenant.id, String(table));
  if (!t || !t.lines.length) return { ok: false, error: `La table ${table} est libre.` };
  const ancien = lirePlan(t);
  if (ancien && ancien.base === (baseTicket(t)) && ancien.parts.some((x) => x.saleId)) return { ok: false, error: "Une part est déjà encaissée : le plan ne peut plus changer." };
  const reglages = reglagesPromo(tenant.settings.company);
  if (reglages.actif && (await chargerPromos(tenant.id, { actives: true })).length) return { ok: false, error: "Des promotions sont actives : la séparation de l'addition les ferait perdre. Encaisse la table en une fois." };
  const T = net.reduce((s, l) => s + l.totalCents, 0);
  let parts: Part[];
  let mode: Plan["mode"];
  try {
    if (p.mode === "convives") {
      if (p.poids.length < 2 || p.poids.length > 12) throw new Error("Choisis entre 2 et 12 convives.");
      parts = partsParLignes(net, p.poids, p.partage); mode = "convives";
    } else if (p.mode === "egal") {
      const n = Math.round(Number(p.n));
      if (!(n >= 2 && n <= 12)) throw new Error("Choisis entre 2 et 12 parts.");
      parts = partsParMontants(net, montantsEgaux(T, n)); mode = "egal";
    } else if (p.mode === "pourcents") {
      const pc = p.pourcents.map((x) => Math.round(Number(x)));
      if (pc.length < 2 || pc.length > 12 || pc.slice(0, -1).some((x) => !(x > 0)) || pc.slice(0, -1).reduce((s, x) => s + x, 0) >= 10000) throw new Error("Pourcentages invalides : le total des parts saisies doit rester sous 100 %.");
      parts = partsParMontants(net, montantsDepuisPourcents(T, pc)); mode = "montants";
    } else {
      const m = p.montants.map((x) => Math.round(Number(x)));
      if (m.length < 2 || m.length > 12) throw new Error("Choisis entre 2 et 12 parts.");
      parts = partsParMontants(net, m); mode = "montants";
    }
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : "Répartition impossible" }; }
  if (parts.some((x) => !x.lines.length || x.amountCents < 0)) return { ok: false, error: "Une part est vide : chaque part doit contenir au moins une ligne." };
  const ctl = controlerParts(net, parts);
  if (ctl) return { ok: false, error: ctl };
  const plan: Plan = { v: 1, mode, base: baseTicket(t), totalCents: T, parts };
  await db.update(schema.tableTickets).set({ extra: { ...t.extra, plan: JSON.stringify(plan) }, updatedAt: new Date() }).where(eq(schema.tableTickets.id, t.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "vente", message: `Table ${table} : addition séparée en ${parts.length} parts (${mode === "convives" ? "par convive" : mode === "egal" ? "parts égales" : "montants"})` });
  revalidatePath("/app/caisse/salle");
  return { ok: true };
}

/** Abandonne le plan de parts (aucune part encaissée). */
export async function annulerParts(table: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const { tenant } = await requireUser();
  const t = await db.query.tableTickets.findFirst({ where: and(eq(schema.tableTickets.tenantId, tenant.id), eq(schema.tableTickets.tableCode, String(table))) });
  if (!t) return { ok: true };
  const plan = lirePlan(t);
  if (plan?.parts.some((x) => x.saleId)) return { ok: false, error: "Une part est déjà encaissée : encaisse les autres parts." };
  const { plan: _p, ...extra } = t.extra;
  void _p;
  await db.update(schema.tableTickets).set({ extra, updatedAt: new Date() }).where(eq(schema.tableTickets.id, t.id));
  revalidatePath("/app/caisse/salle");
  return { ok: true };
}
