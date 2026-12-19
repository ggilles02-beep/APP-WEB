"use server";
import { FUSEAU } from "@/lib/fuseau";

import { FUSEAU } from "@/lib/fuseau";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireAction } from "@/lib/auth";
import { lirePreference } from "@/app/app/preferences-actions";
import { perimetreCaisse } from "@/lib/inventaire-caisse";
import { stockDesDepots } from "@/lib/inventaire-depots";
import { appliquerValidation, stocksActuels } from "@/lib/inventaire-validation";
import { logEvent } from "@/lib/events";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const num = (v: unknown) => { const n = Number(String(v ?? "").replace(",", ".").replace(/\s/g, "")); return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : 0; };
const BASE = "/app/stock/magasin/inventaires";

async function contexte() {
  const { user, tenant } = await requireAction("inventaireCaisse");
  const per = await perimetreCaisse(tenant.settings, (await lirePreference("etablissement")) as string | null);
  if (!per.depot) redirect(`${BASE}?err=depot`);
  return { user, tenant, per };
}

/** Crée l'inventaire du dépôt de la caisse : établissement et dépôt imposés par le serveur, jamais lus du formulaire. Complet, ou limité à une famille. */
export async function creerInventaireCaisse(f: FormData) {
  const { user, tenant, per } = await contexte();
  const famille = str(f, "famille");
  const P = schema.products;
  let rows = await db.select({ p: P, category: schema.categories.name }).from(P).leftJoin(schema.categories, eq(schema.categories.id, P.categoryId))
    .where(and(eq(P.tenantId, tenant.id), isNotNull(P.stock))).orderBy(schema.categories.name, P.name);
  const parents = new Set(rows.map(({ p }) => p.parentId).filter(Boolean));
  rows = rows.filter(({ p }) => !parents.has(p.id) && (p.active || (p.stock ?? 0) !== 0));
  if (famille) rows = rows.filter(({ p, category }) => String((p.profile as Record<string, unknown>).famille ?? "") === famille || category === famille);
  if (!rows.length) redirect(`${BASE}?err=vide`);
  const dernier = await db.query.inventories.findMany({ where: eq(schema.inventories.tenantId, tenant.id), columns: { number: true }, orderBy: (t, { desc }) => [desc(t.number)], limit: 1 });
  const number = (dernier[0]?.number ?? 0) + 1;
  const stockDep = await stockDesDepots(tenant.id, rows.map(({ p }) => p.id), [per.depot]);
  const jour = new Date().toLocaleDateString("fr-CA", { timeZone: FUSEAU });
  const [inv] = await db.insert(schema.inventories).values({
    tenantId: tenant.id, number, createdBy: user.name, type: famille ? "tournant" : "total", dateInventaire: jour, etablissement: per.etab, depot: per.depot,
    label: `Inventaire du ${jour.split("-").reverse().join("/")} — ${famille || "complet"} (caisse ${per.caisse || "—"})`.slice(0, 80),
    lines: rows.map(({ p, category }) => ({ productId: p.id, name: p.name, sku: p.sku, category, expected: stockDep.get(p.id)?.cumul ?? 0, counted: null })),
  }).returning();
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "stock", message: `Inventaire I${String(number).padStart(5, "0")} créé depuis la caisse (${per.etab} / ${per.depot}, ${rows.length} article(s))` });
  revalidatePath("/app/stock", "layout");
  redirect(`${BASE}/fiche?id=${inv.id}`);
}

/**
 * Création depuis la liste choisie par critères (même liste que le back office). Établissement et dépôt toujours ceux de la caisse ;
 * les articles cochés sont revérifiés côté serveur (de ce client, suivis en stock, non génériques).
 */
export async function creerInventaireCaisseSelection(f: FormData) {
  const { user, tenant, per } = await contexte();
  const total = str(f, "type") === "total";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(str(f, "date")) ? str(f, "date") : new Date().toLocaleDateString("fr-CA", { timeZone: FUSEAU });
  const ids = [...new Set(f.getAll("ids").map(String).filter(Boolean))];
  if (!total && !ids.length) redirect(`${BASE}/nouveau?err=vide`);
  const P = schema.products;
  let rows = await db.select({ p: P, category: schema.categories.name }).from(P).leftJoin(schema.categories, eq(schema.categories.id, P.categoryId))
    .where(and(eq(P.tenantId, tenant.id), isNotNull(P.stock), ...(total ? [] : [inArray(P.id, ids)]))).orderBy(schema.categories.name, P.name);
  const parents = new Set(rows.map(({ p }) => p.parentId).filter(Boolean));
  rows = rows.filter(({ p }) => !parents.has(p.id) && (total ? p.active || (p.stock ?? 0) !== 0 : true));
  if (!rows.length) redirect(`${BASE}/nouveau?err=vide`);
  const dernier = await db.query.inventories.findMany({ where: eq(schema.inventories.tenantId, tenant.id), columns: { number: true }, orderBy: (t, { desc }) => [desc(t.number)], limit: 1 });
  const number = (dernier[0]?.number ?? 0) + 1;
  const stockDep = await stockDesDepots(tenant.id, rows.map(({ p }) => p.id), [per.depot]);
  const jour = date.split("-").reverse().join("/");
  const [inv] = await db.insert(schema.inventories).values({
    tenantId: tenant.id, number, createdBy: user.name, type: total ? "total" : "tournant", dateInventaire: date, etablissement: per.etab, depot: per.depot,
    label: (str(f, "label") || [`Inventaire du ${jour}`, total ? "total" : str(f, "criteres") || "tournant"].filter(Boolean).join(" — ")).slice(0, 80),
    lines: rows.map(({ p, category }) => ({ productId: p.id, name: p.name, sku: p.sku, category, expected: stockDep.get(p.id)?.cumul ?? 0, counted: null })),
  }).returning();
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "stock", message: `Inventaire I${String(number).padStart(5, "0")} créé depuis la caisse (${total ? "total" : "tournant"}, ${per.etab} / ${per.depot}, ${rows.length} article(s))` });
  revalidatePath("/app/stock", "layout");
  redirect(`${BASE}/fiche?id=${inv.id}`);
}

/** Comptage, validation ou abandon : seulement pour un inventaire de CE dépôt et de CE magasin. */
export async function saisirInventaireCaisse(f: FormData) {
  const { user, tenant, per } = await contexte();
  const id = str(f, "id");
  const inv = await db.query.inventories.findFirst({ where: and(eq(schema.inventories.id, id), eq(schema.inventories.tenantId, tenant.id)) });
  if (!inv || inv.etablissement !== per.etab || inv.depot !== per.depot) redirect(`${BASE}?err=perimetre`);
  if (inv.status !== "en_cours") redirect(BASE);
  const lines = inv.lines.map((l) => {
    const raw = String(f.get(`c_${l.productId}`) ?? "").trim();
    return { ...l, counted: raw === "" ? null : Math.max(0, num(raw)) };
  });
  const action = str(f, "action");
  const actuels = await stocksActuels(tenant.id, lines.map((l) => l.productId), [per.depot]);
  for (const l of lines) l.mvt = Math.round(((actuels.get(l.productId) ?? l.expected) - l.expected) * 1000) / 1000;
  if (action === "abandonner") {
    await db.update(schema.inventories).set({ status: "abandonne", lines }).where(eq(schema.inventories.id, id));
    revalidatePath("/app/stock", "layout");
    redirect(`${BASE}?ok=abandon`);
  }
  if (action === "valider") {
    const r = await appliquerValidation({ id: user.id, name: user.name }, tenant.id, inv, lines, str(f, "nonComptes") === "zero");
    revalidatePath("/app/stock", "layout");
    redirect(r ? `${BASE}/fiche?id=${id}&ok=valide` : `${BASE}/fiche?id=${id}&err=deja`);
  }
  await db.update(schema.inventories).set({ lines }).where(eq(schema.inventories.id, id));
  redirect(`${BASE}/fiche?id=${id}&ok=1`);
}
