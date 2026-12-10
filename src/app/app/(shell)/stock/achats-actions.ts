"use server";

import { lireInfos } from "@/lib/infos";

import { lirePied } from "@/lib/pied";

import { lireAffectation } from "@/lib/affectation";
import { dimCritFrom, dimInfos, hasDimCrit, matchDims } from "@/lib/dimfiltre";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { addMovement } from "@/lib/stock";
import { articlesSuivis, seriesActives } from "@/lib/series";
import { parseEuros } from "@/lib/money";
import { logEvent } from "@/lib/events";
import { enregistrerReception } from "@/lib/reception";
import { etiquettesReceptionActives } from "@/lib/etiquettes-file";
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
  const ecos = f.getAll("line_eco");
  const valid = ids.map((id, i) => ({ id, qty: num(qtys[i]), cost: String(costs[i] ?? "").trim(), eco: String(ecos[i] ?? "").trim() })).filter((l) => l.id && l.qty > 0);
  if (!valid.length) return [];
  const prods = await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenantId), inArray(schema.products.id, valid.map((l) => l.id))) });
  const byId = new Map(prods.map((p) => [p.id, p]));
  return valid
    .filter((l) => byId.has(l.id))
    .map((l) => {
      const p = byId.get(l.id)!;
      const eco = l.eco ? parseEuros(l.eco) : 0;
      return { productId: p.id, name: p.name, qty: l.qty, unitCostCents: l.cost ? parseEuros(l.cost) : p.costCents, ...(eco > 0 ? { ecoCents: eco } : {}) };
    });
}

/** Lignes de réception d'après l'affectation (clé = rang de la ligne de commande ou d'annonce). */
function lignesAffectees(f: FormData, source: { productId: string; name: string; unitCostCents: number | null; ecoCents?: number }[]) {
  const aff = lireAffectation(f, "aff", "prix");
  return source.flatMap((l, i) => {
    const a = aff.get(String(i));
    return a ? [{ productId: l.productId, name: l.name, qty: a.qte, unitCostCents: a.prixCents ?? l.unitCostCents, ...(l.ecoCents ? { ecoCents: l.ecoCents } : {}) }] : [];
  });
}

// ---------- Commandes fournisseurs ----------
export async function saveCommande(f: FormData) {
  const { user, tenant } = await requireManager();
  const id = str(f, "id");
  const supplier = str(f, "supplier").slice(0, 80);
  if (!supplier) redirect(`/app/stock/commandes/fiche?${id ? `id=${id}&` : ""}err=fournisseur`);
  const lines = await readLines(f, tenant.id);
  const values = { supplier, expectedDate: str(f, "expectedDate") || null, note: str(f, "note").slice(0, 500) || null, pied: lirePied(f), infos: lireInfos(f) };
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
  redirect(str(f, "apres") === "fermer" ? "/app/stock/commandes" : `/app/stock/commandes/fiche?id=${orderId}&ok=1`);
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
  const annonceId = str(f, "annonceId");
  const annonce = annonceId ? await db.query.annonces.findFirst({ where: and(eq(schema.annonces.id, annonceId), eq(schema.annonces.tenantId, tenant.id)) }) : undefined;
  const orderId = annonce ? annonce.orderId ?? "" : str(f, "orderId");
  const order = orderId ? await db.query.purchaseOrders.findFirst({ where: and(eq(schema.purchaseOrders.id, orderId), eq(schema.purchaseOrders.tenantId, tenant.id)) }) : undefined;
  const supplier = (annonce?.supplier ?? order?.supplier ?? str(f, "supplier")).slice(0, 80);
  const back = `/app/stock/receptions/fiche${annonce ? `?annonce=${annonce.id}&` : orderId ? `?commande=${orderId}&` : "?"}`;
  if (!supplier) redirect(`${back}err=fournisseur`);
  const lines = str(f, "mode") === "affectation" ? lignesAffectees(f, annonce?.lines ?? order?.lines ?? []) : await readLines(f, tenant.id);
  if (!lines.length) redirect(`${back}err=vide`);
  const deliveryNote = str(f, "deliveryNote").slice(0, 60) || null;
  const number = await enregistrerReception({ tenantId: tenant.id, user, order, supplier, deliveryNote: deliveryNote ?? annonce?.reference ?? null, lines, majPrixAchat: f.get("majPrixAchat") === "on", annonce, infos: lireInfos(f), pied: lirePied(f) });
  revalidatePath("/app/stock", "layout");
  // Articles suivis par numéro de série : on enchaîne sur la saisie des numéros.
  if (seriesActives(tenant.settings) && (await articlesSuivis(db, tenant.id, lines.map((l) => l.productId))).size) {
    const rec = await db.query.receptions.findFirst({ where: and(eq(schema.receptions.tenantId, tenant.id), eq(schema.receptions.number, number)), columns: { id: true } });
    if (rec) redirect(`/app/stock/series/saisie?reception=${rec.id}&ok=${encodeURIComponent(`Réception R${pad(number)} enregistrée : saisis maintenant les numéros de série.`)}`);
  }
  redirect(str(f, "apres") === "fermer" ? "/app/stock/receptions" : `/app/stock/receptions?ok=${encodeURIComponent(`Réception R${pad(number)} enregistrée : stock mis à jour`)}${etiquettesReceptionActives(tenant.settings.company as Record<string, unknown> | undefined) ? `&etq=${number}` : ""}`);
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
  // Périmètre par fournisseur ou par famille : un article dimensionné suit son générique quand sa fiche n'a pas la valeur.
  const fournisseur = str(f, "fournisseur");
  const famille = str(f, "famille");
  if (fournisseur || famille) {
    const parentIds = [...new Set(rows.map(({ p }) => p.parentId).filter((x): x is string => !!x))];
    const parents = parentIds.length ? await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenant.id), inArray(schema.products.id, parentIds)), columns: { id: true, profile: true } }) : [];
    const pp = new Map(parents.map((x) => [x.id, x.profile as Record<string, unknown>]));
    const val = (p: typeof rows[number]["p"], k: string) => {
      const v = (p.profile as Record<string, unknown>)[k];
      const w = typeof v === "string" && v.trim() ? v : p.parentId ? pp.get(p.parentId)?.[k] : "";
      return typeof w === "string" ? w.trim() : "";
    };
    rows = rows.filter(({ p }) => (!fournisseur || val(p, "fournisseur") === fournisseur) && (!famille || val(p, "famille") === famille));
  }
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
      label: str(f, "label").slice(0, 80) || [
        `Inventaire du ${new Date().toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}`,
        cat && rows[0].category ? `catégorie ${rows[0].category}` : "",
        fournisseur ? `fournisseur ${fournisseur}` : "",
        famille ? `famille ${famille}` : "",
        !cat && !fournisseur && !famille ? "total" : "",
      ].filter(Boolean).join(" — ").slice(0, 80),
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
    // Les articles comptés prennent la quantité comptée (mouvement « inventaire ») ;
    // les non comptés restent inchangés, ou passent à zéro si on l'a choisi.
    const aZero = str(f, "nonComptes") === "zero";
    if (aZero) for (const l of lines) if (l.counted === null) l.counted = 0;
    let n = 0;
    for (const l of lines) {
      if (l.counted === null) continue;
      await addMovement({ tenantId: tenant.id, userId: user.id, productId: l.productId, type: "inventaire", quantity: l.counted, note: `Inventaire I${pad(inv.number)}` });
      n++;
    }
    await db.update(schema.inventories).set({ status: "valide", lines, validatedAt: new Date(), validatedBy: user.name }).where(eq(schema.inventories.id, id));
    await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "cloture", message: `Inventaire I${pad(inv.number)} validé : ${n} article(s) mis à jour${aZero ? " (non comptés mis à zéro)" : ""}` });
    revalidatePath("/app/stock", "layout");
    redirect(`/app/stock/inventaires/fiche?id=${id}&ok=valide`);
  }
  await db.update(schema.inventories).set({ lines }).where(eq(schema.inventories.id, id));
  redirect(`/app/stock/inventaires/fiche?id=${id}&ok=1`);
}

// ---------- Annonces de livraison ----------
/** Enregistre une annonce de livraison (avis d'expédition) : aucun mouvement de stock avant la réception. */
export async function creerAnnonce(f: FormData) {
  const { user, tenant } = await requireManager();
  const orderId = str(f, "orderId");
  const order = orderId ? await db.query.purchaseOrders.findFirst({ where: and(eq(schema.purchaseOrders.id, orderId), eq(schema.purchaseOrders.tenantId, tenant.id)) }) : undefined;
  const supplier = (order?.supplier ?? str(f, "supplier")).slice(0, 80);
  const back = `/app/achats/annonces/fiche?${orderId ? `commande=${orderId}&` : ""}`;
  if (!supplier) redirect(`${back}err=fournisseur`);
  const lines = await readLines(f, tenant.id);
  if (!lines.length) redirect(`${back}err=vide`);
  const [r] = await db.select({ n: sql<number>`coalesce(max(${schema.annonces.number}), 0)::int` }).from(schema.annonces).where(eq(schema.annonces.tenantId, tenant.id));
  const number = (r?.n ?? 0) + 1;
  const [a] = await db.insert(schema.annonces).values({
    tenantId: tenant.id, number, orderId: order?.id ?? null, supplier, reference: str(f, "reference").slice(0, 60) || null,
    expectedDate: str(f, "expectedDate") || null, note: str(f, "note").slice(0, 300) || null, createdBy: user.name, infos: lireInfos(f), pied: lirePied(f),
    lines: lines.map((l) => ({ ...l, recu: 0 })),
  }).returning();
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "stock", message: `Annonce de livraison AL${pad(number)} : ${supplier}, ${lines.length} article(s)` });
  revalidatePath("/app/achats", "layout");
  if (str(f, "apres") === "fermer") redirect("/app/achats/annonces");
  redirect(`/app/achats/annonces/fiche?id=${a.id}&ok=${encodeURIComponent(`Annonce AL${pad(number)} enregistrée : le stock bougera à la réception.`)}`);
}

export async function annulerAnnonce(f: FormData) {
  const { user, tenant } = await requireManager();
  const a = await db.query.annonces.findFirst({ where: and(eq(schema.annonces.id, str(f, "id")), eq(schema.annonces.tenantId, tenant.id)) });
  if (!a || a.status !== "annoncee") redirect("/app/achats/annonces");
  await db.update(schema.annonces).set({ status: "annulee" }).where(eq(schema.annonces.id, a.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "stock", message: `Annonce de livraison AL${pad(a.number)} annulée` });
  revalidatePath("/app/achats", "layout");
  redirect(`/app/achats/annonces/fiche?id=${a.id}&ok=${encodeURIComponent("Annonce annulée.")}`);
}
