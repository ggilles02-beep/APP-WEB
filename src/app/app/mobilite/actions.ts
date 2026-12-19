"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { lireGroupes, partagesDe } from "@/lib/groupes-options";
import { saveTableTicket } from "../caisse/salle-actions";

type Ligne = { productId: string; quantity: number; discountCents: number; note?: string; opts?: string; supp?: number; env?: number };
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

/** Enregistre puis envoie en cuisine et au bar les lignes pas encore envoyées (un bon par poste). Rend les lignes à jour. */
export async function envoyerCommande(p: CommandeTable): Promise<{ ok: true; lines: Ligne[]; bons: string[] } | { ok: false; error: string }> {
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
  const bons: Record<string, { label: string; quantity: number; opts?: string; note?: string }[]> = {};
  for (const l of lines) {
    const delta = l.quantity - (l.env ?? 0);
    const it = info.get(l.productId);
    if (delta <= 0 || !it) continue;
    const segs = (l.opts ?? "").split(" · ").filter(Boolean).map((seg) => ({ seg, poste: it.groupes.find((g) => seg.startsWith(`${g.nom} : `))?.poste ?? it.poste }));
    for (const poste of ["Cuisine", "Bar"]) {
      const mes = segs.filter((s) => s.poste === poste).map((s) => s.seg);
      if (poste !== it.poste && !mes.length) continue;
      (bons[poste] ??= []).push({ label: it.name, quantity: delta, ...(mes.length ? { opts: mes.join(" · ") } : {}), ...(poste === it.poste && l.note ? { note: l.note } : {}) });
    }
  }
  const postes = Object.keys(bons);
  for (const poste of postes) await db.insert(schema.mobiliteBons).values({ tenantId: tenant.id, tableCode: tt.tableCode, poste, lines: bons[poste], sentBy: user.name });
  const maj = lines.map((l) => ({ ...l, env: l.quantity }));
  await db.update(schema.tableTickets).set({ lines: maj, updatedAt: new Date() }).where(eq(schema.tableTickets.id, tt.id));
  if (postes.length) await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "vente", message: `Mobilité : commande de la table ${tt.tableCode} envoyée (${postes.join(", ")})` });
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
