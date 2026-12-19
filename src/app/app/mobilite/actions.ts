"use server";

import { tempsGroupe, nomTemps } from "@/lib/temps-service";
import { revalidatePath } from "next/cache";
import { and, eq, gt, inArray } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { db, schema } from "@/db";
import { createSession, requireUser } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { lireGroupes, partagesDe } from "@/lib/groupes-options";
import { saveTableTicket } from "../caisse/salle-actions";

type Ligne = { productId: string; quantity: number; discountCents: number; note?: string; opts?: string; supp?: number; env?: number; tenv?: number[]; tl?: number; tg?: Record<string, number>; orig?: string };
export type CommandeTable = { table: string; covers?: number | null; lines: Ligne[]; discountCents: number; customerId: string | null; extra: Record<string, string> };

async function ctx() {
  const c = await requireUser();
  if (!c.tenant.settings.modules.mobilite || c.tenant.metier !== "restauration") throw new Error("Module Mobilité inactif");
  return c;
}

/** Ouvre une table libre avec ses couverts : un ticket vide la garde occupée (même ticket que la caisse). */
export async function ouvrirTableMobilite(table: string, covers: number): Promise<{ ok: boolean; error?: string }> {
  const { user, tenant } = await ctx();
  const code = String(table ?? "").trim().slice(0, 20);
  const n = Math.max(1, Math.min(99, Math.round(Number(covers) || 0)));
  if (!code) return { ok: false, error: "Table inconnue" };
  const where = and(eq(schema.tableTickets.tenantId, tenant.id), eq(schema.tableTickets.tableCode, code));
  if (!(await db.query.tableTickets.findFirst({ where }))) {
    await db.insert(schema.tableTickets).values({ tenantId: tenant.id, tableCode: code, covers: n, openedBy: user.name, extra: { service: "Sur place" } });
  }
  revalidatePath("/app/mobilite");
  return { ok: true };
}

/** Enregistre la commande de la table sans l'envoyer. */
export async function enregistrerCommande(p: CommandeTable) {
  await ctx();
  return saveTableTicket(p);
}

/** Enregistre puis envoie en cuisine et au bar (un bon par poste et par temps).
 *  Sans `temps` : les articles ordinaires et le premier temps de chaque formule. Avec `temps` (2 = « envoyer le plat »…) : ce service des formules. */
export async function envoyerCommande(p: CommandeTable, temps?: number): Promise<{ ok: true; lines: Ligne[]; bons: string[] } | { ok: false; error: string }> {
  const { user, tenant } = await ctx();
  const saved = await saveTableTicket({ ...p, extra: { ...p.extra, addition: "" } });
  if (!saved.ok) return saved;
  const where = and(eq(schema.tableTickets.tenantId, tenant.id), eq(schema.tableTickets.tableCode, String(p.table).slice(0, 20)));
  const tt = await db.query.tableTickets.findFirst({ where });
  if (!tt) return { ok: true, lines: [], bons: [] };
  const lines = tt.lines as Ligne[];
  const ids = [...new Set(lines.map((l) => l.productId))];
  const prods = ids.length ? await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenant.id), inArray(schema.products.id, ids)) }) : [];
  const partages = partagesDe(tenant.settings);
  const info = new Map(prods.map((x) => [x.id, { name: x.name, poste: x.attributes.poste === "Bar" ? "Bar" : "Cuisine", groupes: lireGroupes(x.profile.groupesOptions, partages) }]));
  const bons: Record<string, { label: string; quantity: number; opts?: string; note?: string; temps?: string }[]> = {};
  const maj: Ligne[] = [];
  for (const l of lines) {
    const it = info.get(l.productId);
    if (!it) { maj.push(l); continue; }
    const gs = it.groupes.map((g) => ({ ...g, temps: tempsGroupe(g, l.tg) }));
    const tempsDuProduit = [...new Set(gs.map((g) => g.temps).filter((t): t is number => !!t))].sort((a, b) => a - b);
    const segs = (l.opts ?? "").split(" · ").filter(Boolean).map((seg) => { const g = gs.find((x) => seg.startsWith(`${x.nom} : `)); return { seg, poste: g?.poste ?? it.poste, temps: g?.temps, nomTemps: g?.nom }; });
    if (!tempsDuProduit.length) {
      // Article à la carte : sans temps ou temps 1, il part avec la commande ; sinon avec son service (« envoyer le plat »).
      const delta = l.quantity - (l.env ?? 0);
      const tl = l.tl ?? 0;
      const part = temps ? tl === temps : tl <= 1;
      if (!part || delta <= 0) { maj.push(l); continue; }
      for (const poste of ["Cuisine", "Bar"]) {
        const mes = segs.filter((s2) => s2.poste === poste).map((s2) => s2.seg);
        if (poste !== it.poste && !mes.length) continue;
        (bons[poste] ??= []).push({ label: it.name, quantity: delta, ...(mes.length ? { opts: mes.join(" · ") } : {}), ...(poste === it.poste && l.note ? { note: l.note } : {}), ...(tl ? { temps: nomTemps(tl) } : {}) });
      }
      maj.push({ ...l, env: l.quantity });
      continue;
    }
    // Formule : les groupes sans temps partent avec le premier service ; chaque temps part une seule fois.
    const deja = new Set(l.tenv ?? []);
    const aEnvoyer = temps ? [temps] : [tempsDuProduit[0]];
    const tenv = new Set(deja);
    for (const t of aEnvoyer) {
      if (!tempsDuProduit.includes(t) || deja.has(t)) continue;
      const mesSegs = segs.filter((s2) => (s2.temps ?? tempsDuProduit[0]) === t);
      const noms = [...new Set(mesSegs.map((s2) => s2.nomTemps).filter(Boolean))].join(" / ");
      for (const poste of ["Cuisine", "Bar"]) {
        const mes = mesSegs.filter((s2) => s2.poste === poste).map((s2) => s2.seg);
        if (!mes.length && !(poste === it.poste && t === tempsDuProduit[0])) continue;
        (bons[poste] ??= []).push({ label: it.name, quantity: l.quantity, ...(mes.length ? { opts: mes.join(" · ") } : {}), ...(poste === it.poste && t === tempsDuProduit[0] && l.note ? { note: l.note } : {}), temps: noms || `Temps ${t}` });
      }
      tenv.add(t);
    }
    const tout = tempsDuProduit.every((t) => tenv.has(t));
    maj.push({ ...l, tenv: [...tenv].sort((a, b) => a - b), ...(tout ? { env: l.quantity } : {}) });
  }
  const postes = Object.keys(bons);
  for (const poste of postes) await db.insert(schema.mobiliteBons).values({ tenantId: tenant.id, tableCode: tt.tableCode, poste, lines: bons[poste], sentBy: user.name });
  await db.update(schema.tableTickets).set({ lines: maj, updatedAt: new Date() }).where(eq(schema.tableTickets.id, tt.id));
  if (postes.length) await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "vente", message: `Mobilité : commande de la table ${tt.tableCode} envoyée (${postes.join(", ")}${temps ? `, service ${temps}` : ""})` });
  revalidatePath("/app/mobilite");
  revalidatePath("/app/mobilite/cuisine");
  return { ok: true, lines: maj, bons: postes };
}

/** Demande l'addition : la table reste ouverte, la caisse l'encaisse (aucune pièce de vente créée ici). */
export async function demanderAddition(p: CommandeTable): Promise<{ ok: boolean; error?: string }> {
  await ctx();
  const r = await saveTableTicket({ ...p, extra: { ...p.extra, addition: "demandee" } });
  revalidatePath("/app/mobilite");
  revalidatePath("/app/caisse/salle");
  return r.ok ? { ok: true } : r;
}

/** Écran cuisine et bar : nouveau → prêt → servi. */
export async function avancerBon(id: string, statut: "pret" | "servi") {
  const { tenant } = await ctx();
  await db.update(schema.mobiliteBons)
    .set({ status: statut, ...(statut === "pret" ? { readyAt: new Date() } : {}) })
    .where(and(eq(schema.mobiliteBons.id, id), eq(schema.mobiliteBons.tenantId, tenant.id)));
  revalidatePath("/app/mobilite/cuisine");
}

const PIN_MAX = 5, PIN_FENETRE_MS = 15 * 60 * 1000;

/** Liste des serveurs qui ont un code (hors gérants) : pour changer de serveur sur une tablette déjà connectée. */
export async function serveursAvecCode() {
  const { tenant } = await ctx();
  const us = await db.query.users.findMany({ where: and(eq(schema.users.tenantId, tenant.id), eq(schema.users.active, true), eq(schema.users.role, "vendeur")), columns: { id: true, name: true, pinHash: true } });
  return us.filter((u) => u.pinHash).map((u) => ({ id: u.id, name: u.name })).sort((a, b) => a.name.localeCompare(b.name));
}

/** Change de serveur avec son code. Seulement sur une tablette déjà connectée à l'espace, jamais pour un gérant ;
 *  5 codes faux en 15 minutes bloquent ce serveur pendant 15 minutes. */
export async function ouvrirSessionServeur(userId: string, pin: string): Promise<{ ok: boolean; error?: string }> {
  const { tenant } = await ctx();
  const cible = await db.query.users.findFirst({ where: and(eq(schema.users.id, userId), eq(schema.users.tenantId, tenant.id)) });
  if (!cible || !cible.active || cible.role !== "vendeur" || !cible.pinHash) return { ok: false, error: "Code incorrect" };
  const depuis = new Date(Date.now() - PIN_FENETRE_MS);
  const echecs = await db.query.events.findMany({ where: and(eq(schema.events.userId, cible.id), eq(schema.events.type, "connexion_echec"), gt(schema.events.createdAt, depuis)), columns: { id: true } });
  if (echecs.length >= PIN_MAX) return { ok: false, error: "Trop d'essais : réessaie dans quelques minutes." };
  if (!/^\d{4,6}$/.test(String(pin ?? "")) || !(await bcrypt.compare(String(pin), cible.pinHash))) {
    await logEvent({ tenantId: tenant.id, userId: cible.id, userName: cible.name, type: "connexion_echec", message: "Échec de connexion : code serveur incorrect (tablette)" });
    return { ok: false, error: "Code incorrect" };
  }
  await createSession(cible.id, tenant.id);
  await logEvent({ tenantId: tenant.id, userId: cible.id, userName: cible.name, type: "connexion", message: "Connexion par code serveur (tablette Mobilité)" });
  revalidatePath("/app", "layout");
  return { ok: true };
}
