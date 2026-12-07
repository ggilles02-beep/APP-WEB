"use server";

import { dimCritFrom, dimInfos, hasDimCrit, matchDims } from "@/lib/dimfiltre";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { addMovement } from "@/lib/stock";
import { parseEuros } from "@/lib/money";
import { logEvent } from "@/lib/events";
import { prixCalcule } from "@/lib/articles";
import type { OrderLine } from "@/db/schema";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const num = (v: unknown) => {
  const n = Number(String(v ?? "").replace(",", ".").replace(/\s/g, ""));
  return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : 0;
};
const pad = (n: number) => String(n).padStart(5, "0");

async function nextNumber(table: typeof schema.purchaseOrders | typeof schema.receptions | typeof schema.inventories, tenantId: string) {
  const [r] = await db.select({ n: sql<number>`coalesce(max(${table.number}), 0)::int` }).from(table).where(eq(table.tenantId, tenantId));
  return (r?.n ?? 0) + 1;
}

/** Lignes envoyées par l'éditeur de lignes (productId[], qty[], cost[]), relues en base. */
async function readLines(f: FormData, tenantId: string) {
  const ids = f.getAll("line_product").map(String);
  const qtys = f.getAll("line_qty");
  const costs = f.getAll("line_cost");
  const valid = ids.map((id, i) => ({ id, qty: num(qtys[i]), cost: String(costs[i] ?? "").trim() })).filter((l) => l.id && l.qty > 0);
  if (!valid.length) return [];
  const prods = await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenantId), inArray(schema.products.id, valid.map((l) => l.id))) });
  const byId = new Map(prods.map((p) => [p.id, p]));
  return valid
    .filter((l) => byId.has(l.id))
    .map((l) => {
      const p = byId.get(l.id)!;
      return { productId: p.id, name: p.name, qty: l.qty, unitCostCents: l.cost ? parseEuros(l.cost) : p.costCents };
    });
}

// ---------- Commandes fournisseurs ----------
export async function saveCommande(f: FormData) {
  const { user, tenant } = await requireManager();
  const id = str(f, "id");
  const supplier = str(f, "supplier").slice(0, 80);
  if (!supplier) redirect(`/app/stock/commandes/fiche?${id ? `id=${id}&` : ""}err=fournisseur`);
  const lines = await readLines(f, tenant.id);
  const values = { supplier, expectedDate: str(f, "expectedDate") || null, note: str(f, "note").slice(0, 500) || null };
  let orderId = id;
  if (id) {
    const o = await db.query.purchaseOrders.findFirst({ where: and(eq(schema.purchaseOrders.id, id), eq(schema.purchaseOrders.tenantId, tenant.id)) });
    if (!o) redirect("/app/stock/commandes");
    if (o.status !== "brouillon" && o.status !== "envoyee") redirect(`/app/stock/commandes/fiche?id=${id}&err=statut`);
    const received = new Map(o.lines.map((l) => [l.productId, l.received]));
    const merged: OrderLine[] = lines.map((l) => ({ ...l, received: received.get(l.productId) ?? 0 }));
    await db.update(schema.purchaseOrders).set({ ...values, lines: merged, updatedAt: new Date() }).where(eq(schema.purchaseOrders.id, id));
  } else {
    const number = await nextNumber(schema.purchaseOrders, tenant.id);
    const [o] = await db
      .insert(schema.purchaseOrders)
      .values({ ...values, tenantId: tenant.id, number, lines: lines.map((l) => ({ ...l, received: 0 })), createdBy: user.name })
      .returning();
    orderId = o.id;
    await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Commande fournisseur C${pad(number)} créée (${supplier})` });
  }
  revalidatePath("/app/stock", "layout");
  redirect(`/app/stock/commandes/fiche?id=${orderId}&ok=1`);
}

export async function statutCommande(f: FormData) {
  const { tenant } = await requireManager();
  const id = str(f, "id");
  const statut = str(f, "statut");
  if (!["envoyee", "annulee", "brouillon"].includes(statut)) redirect("/app/stock/commandes");
  await db
    .update(schema.purchaseOrders)
    .set({ status: statut, updatedAt: new Date() })
    .where(and(eq(schema.purchaseOrders.id, id), eq(schema.purchaseOrders.tenantId, tenant.id)));
  revalidatePath("/app/stock", "layout");
  redirect(`/app/stock/commandes/fiche?id=${id}&ok=1`);
}

/** Crée une commande brouillon à partir des propositions de réassort cochées. */
export async function commandeDepuisReassort(f: FormData) {
  const { user, tenant } = await requireManager();
  const lines = await readLines(f, tenant.id);
  if (!lines.length) redirect("/app/stock/reassort?err=vide");
  const number = await nextNumber(schema.purchaseOrders, tenant.id);
  const [o] = await db
    .insert(schema.purchaseOrders)
    .values({ tenantId: tenant.id, number, supplier: str(f, "supplier").slice(0, 80) || "À préciser", lines: lines.map((l) => ({ ...l, received: 0 })), createdBy: user.name, note: "Créée depuis les propositions de réassort" })
    .returning();
  revalidatePath("/app/stock", "layout");
  redirect(`/app/stock/commandes/fiche?id=${o.id}&ok=1`);
}

// ---------- Réceptions ----------
export async function receptionner(f: FormData) {
  const { user, tenant } = await requireManager();
  const orderId = str(f, "orderId");
  const order = orderId ? await db.query.purchaseOrders.findFirst({ where: and(eq(schema.purchaseOrders.id, orderId), eq(schema.purchaseOrders.tenantId, tenant.id)) }) : undefined;
  const supplier = (order?.supplier ?? str(f, "supplier")).slice(0, 80);
  const back = `/app/stock/receptions/fiche${orderId ? `?commande=${orderId}&` : "?"}`;
  if (!supplier) redirect(`${back}err=fournisseur`);
  const lines = await readLines(f, tenant.id);
  if (!lines.length) redirect(`${back}err=vide`);
  const number = await nextNumber(schema.receptions, tenant.id);
  const ref = `R${pad(number)}${order ? ` (commande C${pad(order.number)})` : ""}`;
  const deliveryNote = str(f, "deliveryNote").slice(0, 60) || null;
  for (const l of lines) {
    const prod = await db.query.products.findFirst({ where: and(eq(schema.products.id, l.productId), eq(schema.products.tenantId, tenant.id)) });
    await addMovement({ tenantId: tenant.id, userId: user.id, productId: l.productId, type: "entree", quantity: l.qty, note: `Réception ${ref} — ${supplier}${deliveryNote ? ` — BL ${deliveryNote}` : ""}` });
    if (prod && l.unitCostCents != null) {
      // Dernier prix d'achat et prix moyen pondéré (PMP) de la fiche article.
      const onHand = Math.max(0, prod.stock ?? 0);
      const oldPmp = typeof prod.profile.pmpCents === "number" ? prod.profile.pmpCents : prod.costCents ?? l.unitCostCents;
      const pmpCents = Math.round((onHand * oldPmp + l.qty * l.unitCostCents) / (onHand + l.qty || 1));
      const profile = { ...prod.profile, dernierAchatCents: l.unitCostCents, pmpCents };
      const set: Partial<typeof schema.products.$inferInsert> = { profile };
      if (f.get("majPrixAchat") === "on") {
        set.costCents = l.unitCostCents;
        const coef = typeof prod.profile.coef === "number" ? prod.profile.coef : 0;
        if (prod.profile.recalcAuto === true && coef > 0 && prod.profile.coefBase !== "revient") {
          set.priceCents = prixCalcule(l.unitCostCents, coef, prod.vatRate, String(prod.profile.arrondi ?? ""));
        }
      }
      await db.update(schema.products).set(set).where(eq(schema.products.id, prod.id));
    }
  }
  await db.insert(schema.receptions).values({ tenantId: tenant.id, number, orderId: order?.id ?? null, supplier, deliveryNote, lines, createdBy: user.name });
  if (order) {
    const got = new Map<string, number>();
    for (const l of lines) got.set(l.productId, (got.get(l.productId) ?? 0) + l.qty);
    const updated = order.lines.map((l) => ({ ...l, received: Math.round((l.received + (got.get(l.productId) ?? 0)) * 1000) / 1000 }));
    const done = updated.every((l) => l.received >= l.qty);
    await db.update(schema.purchaseOrders).set({ lines: updated, status: done ? "recue" : "partielle", updatedAt: new Date() }).where(eq(schema.purchaseOrders.id, order.id));
  }
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "import", message: `Réception ${ref} : ${lines.length} article(s) entrés en stock` });
  revalidatePath("/app/stock", "layout");
  redirect(`/app/stock/receptions?ok=${encodeURIComponent(`Réception R${pad(number)} enregistrée : stock mis à jour`)}`);
}

// ---------- Inventaires ----------
export async function creerInventaire(f: FormData) {
  const { user, tenant } = await requireManager();
  const cat = str(f, "categoryId");
  let rows = await db
    .select({ p: schema.products, category: schema.categories.name })
    .from(schema.products)
    .leftJoin(schema.categories, eq(schema.categories.id, schema.products.categoryId))
    .where(and(eq(schema.products.tenantId, tenant.id), isNotNull(schema.products.stock), ...(cat ? [eq(schema.products.categoryId, cat)] : [])))
    .orderBy(schema.categories.name, schema.products.name);
  // Critère de dimension (ex. toutes les tailles M en noir) : n'inventorier que les articles dimensionnés qui répondent.
  const dc = dimCritFrom(Object.fromEntries([...f.entries()].map(([k, v]) => [k, String(v)])));
  if (hasDimCrit(dc)) {
    const di = await dimInfos(tenant.id);
    rows = rows.filter(({ p }) => matchDims(di.get(p.id), dc));
  }
  if (!rows.length) redirect("/app/stock/inventaires?err=vide");
  const number = await nextNumber(schema.inventories, tenant.id);
  const [inv] = await db
    .insert(schema.inventories)
    .values({
      tenantId: tenant.id, number, createdBy: user.name,
      label: str(f, "label").slice(0, 80) || `Inventaire du ${new Date().toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}${cat && rows[0].category ? ` — ${rows[0].category}` : ""}`,
      lines: rows.map(({ p, category }) => ({ productId: p.id, name: p.name, sku: p.sku, category, expected: p.stock ?? 0, counted: null })),
    })
    .returning();
  revalidatePath("/app/stock", "layout");
  redirect(`/app/stock/inventaires/fiche?id=${inv.id}`);
}

export async function saisirInventaire(f: FormData) {
  const { user, tenant } = await requireManager();
  const id = str(f, "id");
  const inv = await db.query.inventories.findFirst({ where: and(eq(schema.inventories.id, id), eq(schema.inventories.tenantId, tenant.id)) });
  if (!inv || inv.status !== "en_cours") redirect("/app/stock/inventaires");
  const lines = inv.lines.map((l) => {
    const raw = String(f.get(`c_${l.productId}`) ?? "").trim();
    return { ...l, counted: raw === "" ? null : Math.max(0, num(raw)) };
  });
  const action = str(f, "action");
  if (action === "abandonner") {
    await db.update(schema.inventories).set({ status: "abandonne", lines }).where(eq(schema.inventories.id, id));
    revalidatePath("/app/stock", "layout");
    redirect("/app/stock/inventaires?ok=abandon");
  }
  if (action === "valider") {
    // Les articles non comptés gardent leur stock ; les autres prennent la quantité comptée (mouvement « inventaire »).
    let n = 0;
    for (const l of lines) {
      if (l.counted === null) continue;
      await addMovement({ tenantId: tenant.id, userId: user.id, productId: l.productId, type: "inventaire", quantity: l.counted, note: `Inventaire I${pad(inv.number)}` });
      n++;
    }
    await db.update(schema.inventories).set({ status: "valide", lines, validatedAt: new Date(), validatedBy: user.name }).where(eq(schema.inventories.id, id));
    await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "cloture", message: `Inventaire I${pad(inv.number)} validé : ${n} article(s) mis à jour` });
    revalidatePath("/app/stock", "layout");
    redirect(`/app/stock/inventaires/fiche?id=${id}&ok=valide`);
  }
  await db.update(schema.inventories).set({ lines }).where(eq(schema.inventories.id, id));
  redirect(`/app/stock/inventaires/fiche?id=${id}&ok=1`);
}
