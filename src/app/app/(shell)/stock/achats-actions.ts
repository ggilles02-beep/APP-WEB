"use server";

import { apercuAchat } from "@/lib/apercu";
import { lireInfos } from "@/lib/infos";

import { lirePied } from "@/lib/pied";

import { lireAffectation } from "@/lib/affectation";
import { dimCritFrom, dimInfos, hasDimCrit, matchDims } from "@/lib/dimfiltre";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { addMovement } from "@/lib/stock";
import { articlesSuivis, seriesActives } from "@/lib/series";
import { parseEuros } from "@/lib/money";
import { logEvent } from "@/lib/events";
import { enregistrerReception } from "@/lib/reception";
import { etiquettesReceptionActives } from "@/lib/etiquettes-file";
import type { OrderLine } from "@/db/schema";
import { lireTableur } from "@/lib/tableur";
import { enregistrerRapport, lienRapport } from "@/lib/rapports";
import { codesArticle } from "@/lib/achats";
import { mouvementsDeValidation } from "@/lib/inventaire-devalidation";
import { listeDepots, stockDesDepots, depotsValides } from "@/lib/inventaire-depots";
import { etablissementsInventaire } from "@/lib/inventaire-etab";
import { lirePreference } from "@/app/app/preferences-actions";
import { METHODES_VALO, METHODES_COURTES, estMethodeValo, valorisationArticles, type MethodeValo } from "@/lib/valorisation";
import { articleRows } from "@/lib/recherche";
import { CRITERES, repondAuxCriteres } from "@/lib/inventaire-criteres";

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
    // Commande faite depuis une annonce de livraison : l'annonce y est rattachée et n'est plus proposée (GYL 11 déc.).
    const annonceId = str(f, "annonceId");
    if (annonceId) await db.update(schema.annonces).set({ orderId: o.id }).where(and(eq(schema.annonces.id, annonceId), eq(schema.annonces.tenantId, tenant.id), isNull(schema.annonces.orderId)));
    await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Commande fournisseur C${pad(number)} créée (${supplier})` });
  }
  revalidatePath("/app/stock", "layout");
  const suite = str(f, "apres") === "fermer" ? "/app/stock/commandes" : `/app/stock/commandes/fiche?id=${orderId}&ok=1`;
  // Nouvelle pièce : aperçu PDF tout de suite (GYL 11 déc.).
  redirect(id ? suite : apercuAchat("commande", orderId, suite));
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
  redirect(apercuAchat("commande", o.id, `/app/stock/commandes/fiche?id=${o.id}&ok=1`));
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
  const suite = str(f, "apres") === "fermer" ? "/app/stock/receptions" : `/app/stock/receptions?ok=${encodeURIComponent(`Réception R${pad(number)} enregistrée : stock mis à jour`)}${etiquettesReceptionActives(tenant.settings.company as Record<string, unknown> | undefined) ? `&etq=${number}` : ""}`;
  const recCree = await db.query.receptions.findFirst({ where: and(eq(schema.receptions.tenantId, tenant.id), eq(schema.receptions.number, number)), columns: { id: true } });
  redirect(recCree ? apercuAchat("reception", recCree.id, suite) : suite);
}

// ---------- Inventaires ----------
export async function creerInventaire(f: FormData) {
  const { user, tenant } = await requireManager();
  // Inventaire total : tous les articles suivis en stock ; tournant : une partie (catégorie, fournisseur, famille, dimensions).
  const total = str(f, "type") === "total";
  const cat = total ? "" : str(f, "categoryId");
  let rows = await db
    .select({ p: schema.products, category: schema.categories.name })
    .from(schema.products)
    .leftJoin(schema.categories, eq(schema.categories.id, schema.products.categoryId))
    .where(and(eq(schema.products.tenantId, tenant.id), isNotNull(schema.products.stock), ...(cat ? [eq(schema.products.categoryId, cat)] : [])))
    .orderBy(schema.categories.name, schema.products.name);
  // Périmètre par fournisseur ou par famille : un article dimensionné suit son générique quand sa fiche n'a pas la valeur.
  const fournisseur = total ? "" : str(f, "fournisseur");
  const famille = total ? "" : str(f, "famille");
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
  if (!total && hasDimCrit(dc)) {
    const di = await dimInfos(tenant.id);
    rows = rows.filter(({ p }) => matchDims(di.get(p.id), dc));
  }
  if (!rows.length) redirect("/app/stock/inventaires?err=vide");
  const number = await nextNumber(schema.inventories, tenant.id);
  const [inv] = await db
    .insert(schema.inventories)
    .values({
      tenantId: tenant.id, number, createdBy: user.name, type: total ? "total" : "tournant",
      label: str(f, "label").slice(0, 80) || [
        `Inventaire du ${new Date().toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}`,
        cat && rows[0].category ? `catégorie ${rows[0].category}` : "",
        fournisseur ? `fournisseur ${fournisseur}` : "",
        famille ? `famille ${famille}` : "",
        total ? "total" : !cat && !fournisseur && !famille ? "tournant" : "",
      ].filter(Boolean).join(" — ").slice(0, 80),
      lines: rows.map(({ p, category }) => ({ productId: p.id, name: p.name, sku: p.sku, category, expected: p.stock ?? 0, counted: null })),
    })
    .returning();
  revalidatePath("/app/stock", "layout");
  redirect(`/app/stock/inventaires/fiche?id=${inv.id}`);
}

/**
 * Création depuis la fenêtre « Nouvel inventaire » (GYL 11 déc.) : date choisie, tournant ou total, articles cochés
 * après sélection multicritère. Total : tous les articles suivis en stock (non dimensionnés génériques).
 */
export async function creerInventaireSelection(f: FormData) {
  const { user, tenant } = await requireManager();
  const total = str(f, "type") === "total";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(str(f, "date")) ? str(f, "date") : new Date().toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" });
  const ids = [...new Set(f.getAll("ids").map(String).filter(Boolean))];
  if (!total && !ids.length) redirect("/app/stock/inventaires/nouveau?err=vide");
  const P = schema.products;
  let rows = await db
    .select({ p: P, category: schema.categories.name })
    .from(P)
    .leftJoin(schema.categories, eq(schema.categories.id, P.categoryId))
    .where(and(eq(P.tenantId, tenant.id), isNotNull(P.stock), ...(total ? [] : [inArray(P.id, ids)])))
    .orderBy(schema.categories.name, P.name);
  if (total) {
    const parents = new Set(rows.map(({ p }) => p.parentId).filter(Boolean));
    rows = rows.filter(({ p }) => !parents.has(p.id) && (p.active || (p.stock ?? 0) !== 0));
  }
  if (!rows.length) redirect("/app/stock/inventaires/nouveau?err=vide");
  const number = await nextNumber(schema.inventories, tenant.id);
  const jour = date.split("-").reverse().join("/");
  // Établissement et dépôts inventoriés (GYL 12 déc.) : le stock théorique est celui de ces dépôts, les écarts et mouvements ne touchent qu'eux.
  const { d: droits } = await requireManager();
  const pref = (await lirePreference("etablissement")) as string | null;
  const { mien, liste } = etablissementsInventaire(tenant.settings, { gerant: droits.gerant, autres: droits.action("stockAutres"), pref });
  const etabVoulu = str(f, "etab");
  const etab = liste.some((e) => e.code === etabVoulu) ? etabVoulu : mien;
  const depotsInv = depotsValides(tenant.settings, etab, f.getAll("depot").flatMap((v) => listeDepots(String(v))));
  const stockDep = await stockDesDepots(tenant.id, rows.map(({ p }) => p.id), depotsInv);
  const [inv] = await db
    .insert(schema.inventories)
    .values({
      tenantId: tenant.id, number, createdBy: user.name, type: total ? "total" : "tournant", dateInventaire: date, etablissement: etab, depot: depotsInv.join(","),
      label: str(f, "label").slice(0, 80) || [`Inventaire du ${jour}`, total ? "total" : str(f, "criteres") || "tournant"].filter(Boolean).join(" — ").slice(0, 80),
      lines: rows.map(({ p, category }) => ({ productId: p.id, name: p.name, sku: p.sku, category, expected: stockDep.get(p.id)?.cumul ?? 0, counted: null })),
    })
    .returning();
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "stock", message: `Inventaire I${String(number).padStart(5, "0")} créé (${total ? "total" : "tournant"}, ${rows.length} article(s), date ${jour})` });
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
  // Stock bloqué à la création (expected) : les mouvements faits depuis (ventes, réceptions…) réajustent le compté.
  const actuels = await stocksActuels(tenant.id, lines.map((l) => l.productId), listeDepots(inv.depot));
  for (const l of lines) l.mvt = Math.round(((actuels.get(l.productId) ?? l.expected) - l.expected) * 1000) / 1000;
  if (action === "abandonner") {
    await db.update(schema.inventories).set({ status: "abandonne", lines }).where(eq(schema.inventories.id, id));
    revalidatePath("/app/stock", "layout");
    redirect("/app/stock/inventaires?ok=abandon");
  }
  if (action === "valider") {
    // Les articles comptés prennent la quantité comptée (mouvement « inventaire ») ;
    // les non comptés restent inchangés, ou passent à zéro si on l'a choisi.
    const r = await appliquerValidation({ id: user.id, name: user.name }, tenant.id, inv, lines, str(f, "nonComptes") === "zero");
    if (!r) redirect(`/app/stock/inventaires/fiche?id=${id}&err=deja`);
    revalidatePath("/app/stock", "layout");
    redirect(`/app/stock/inventaires/fiche?id=${id}&ok=valide`);
  }
  await db.update(schema.inventories).set({ lines }).where(eq(schema.inventories.id, id));
  redirect(`/app/stock/inventaires/fiche?id=${id}&ok=1`);
}

type LigneInv = typeof schema.inventories.$inferSelect["lines"][number];
/**
 * Valide un inventaire : l'état passe d'abord à « validé » (une seule validation possible, même en cas de double clic),
 * puis chaque article compté reçoit son mouvement « inventaire ». Renvoie le nombre d'articles mis à jour, ou null si déjà validé.
 */
async function appliquerValidation(user: { id: string; name: string }, tenantId: string, inv: typeof schema.inventories.$inferSelect, lines: LigneInv[], aZero: boolean) {
  const pris = await db.update(schema.inventories).set({ status: "valide", validatedAt: new Date(), validatedBy: user.name }).where(and(eq(schema.inventories.id, inv.id), eq(schema.inventories.status, "en_cours"))).returning({ id: schema.inventories.id });
  if (!pris.length) return null;
  const depots = listeDepots(inv.depot);
  const actuels = await stocksActuels(tenantId, lines.map((l) => l.productId), depots);
  for (const l of lines) l.mvt = Math.round(((actuels.get(l.productId) ?? l.expected) - l.expected) * 1000) / 1000;
  if (aZero) for (const l of lines) if (l.counted === null) l.counted = 0;
  let n = 0;
  try {
    const parDep = depots.length ? await stockDesDepots(tenantId, lines.map((l) => l.productId), depots) : null;
    const totaux = await stocksActuels(tenantId, lines.map((l) => l.productId));
    for (const l of lines) {
      if (l.counted === null) continue;
      const retenu = Math.max(0, Math.round((l.counted + (l.mvt ?? 0)) * 1000) / 1000);
      const noteBase = `Inventaire I${pad(inv.number)}`;
      const detail = l.mvt ? ` (compté ${l.counted}, mouvements depuis ${l.mvt})` : "";
      if (!parDep) {
        await addMovement({ tenantId, userId: user.id, productId: l.productId, type: "inventaire", quantity: retenu, note: noteBase + detail });
        n++;
        continue;
      }
      // Inventaire de dépôts : seul l'écart entre le retenu et le stock actuel des dépôts inventoriés est appliqué, sur ces dépôts.
      // Écart positif : au premier dépôt ; écart négatif : prélevé dépôt par dépôt dans l'ordre (sans passer sous zéro), le reste sur le premier.
      let ecart = Math.round((retenu - (actuels.get(l.productId) ?? 0)) * 1000) / 1000;
      const dep = parDep.get(l.productId)!.parDepot;
      const parts: [string, number][] = [];
      if (ecart > 0) parts.push([depots[0], ecart]);
      else if (ecart < 0) {
        for (const d of depots) { const prise = Math.min(Math.max(0, dep.get(d) ?? 0), -ecart); if (prise > 0) { parts.push([d, -prise]); ecart += prise; } if (ecart >= 0) break; }
        if (ecart < 0) parts.push([depots[0], ecart]);
      }
      let courant = totaux.get(l.productId) ?? 0;
      for (const [d, delta] of parts) {
        courant = Math.round((courant + delta) * 1000) / 1000;
        await addMovement({ tenantId, userId: user.id, productId: l.productId, type: "inventaire", quantity: courant, depot: d, note: `${noteBase} [dépôt ${d}]${detail}` });
      }
      if (!parts.length) await addMovement({ tenantId, userId: user.id, productId: l.productId, type: "inventaire", quantity: courant, depot: depots[0], note: `${noteBase} [dépôt ${depots[0]}]${detail}` });
      n++;
    }
  } catch (e) {
    await db.update(schema.inventories).set({ status: "en_cours", validatedAt: null, validatedBy: null }).where(eq(schema.inventories.id, inv.id));
    throw e;
  }
  await db.update(schema.inventories).set({ lines }).where(eq(schema.inventories.id, inv.id));
  await logEvent({ tenantId, userId: user.id, userName: user.name, type: "cloture", message: `Inventaire I${pad(inv.number)} validé : ${n} article(s) mis à jour${aZero ? " (non comptés mis à zéro)" : ""}` });
  return n;
}

/** Éditions d'un inventaire (GYL 12 déc.) : feuille de comptage, état des écarts, valorisation ; rapport A4 avec Imprimer / Télécharger / Fermer. */
export async function editerInventaire(f: FormData) {
  const { user, tenant } = await requireManager();
  const retour = "/app/stock/inventaires/editions";
  const inv0 = await db.query.inventories.findFirst({ where: and(eq(schema.inventories.id, str(f, "id")), eq(schema.inventories.tenantId, tenant.id)) });
  if (!inv0) redirect(`${retour}?err=choix`);
  const etat = str(f, "etat");
  // Mêmes critères de sélection que la création d'un inventaire (GYL 12 déc.) : l'édition ne porte que sur les articles retenus.
  const sp: Record<string, string> = {};
  for (const [k, v] of f.entries()) if (typeof v === "string" && v) sp[k] = v;
  const statut = sp.statut ?? "";
  const infos0: [string, string][] = [];
  const critere = CRITERES.some(([k]) => sp[k]) || !!sp.q || sp.stock === "1" || !!sp.actif || Object.keys(sp).some((k) => /^dim|^masque/.test(k));
  let inv = inv0;
  if (critere) {
    const { rows } = await articleRows(tenant.id, tenant.settings, tenant.metier);
    const byIdA = new Map(rows.map((r) => [r.id, r]));
    const dc = dimCritFrom(sp);
    const di = hasDimCrit(dc) ? await dimInfos(tenant.id) : null;
    inv = { ...inv0, lines: inv0.lines.filter((l) => { const r = byIdA.get(l.productId); return !!r && repondAuxCriteres(byIdA, r, sp, dc, di) && (!sp.actif || (sp.actif === "oui") === r.active); }) };
  }
  // Statut de ligne : compté, non compté, avec écart, écart positif, écart négatif.
  const ecartDe = (l: LigneInv) => (l.counted === null ? 0 : Math.round((l.counted - l.expected) * 1000) / 1000);
  if (statut) {
    inv = { ...inv, lines: inv.lines.filter((l) => statut === "compte" ? l.counted !== null : statut === "noncompte" ? l.counted === null : statut === "ecart" ? l.counted !== null && ecartDe(l) !== 0 : statut === "plus" ? ecartDe(l) > 0 : statut === "moins" ? ecartDe(l) < 0 : true) };
  }
  if ((critere || statut) && !inv.lines.length) redirect(`${retour}?err=vide`);
  const prods = await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenant.id), inArray(schema.products.id, inv.lines.map((l) => l.productId))), columns: { id: true, costCents: true, profile: true, parentId: true } });
  const par = new Map(prods.map((p) => [p.id, p]));
  // Tri multiple (ordre et sens) choisi dans la fenêtre des critères.
  const valTri = (l: LigneInv, k: string): string | number => {
    const p = par.get(l.productId);
    if (k === "sku") return l.sku ?? "";
    if (k === "name") return l.name;
    if (k === "category") return l.category ?? "";
    if (k === "famille") return p && typeof p.profile.famille === "string" ? p.profile.famille : "";
    if (k === "expected") return l.expected;
    if (k === "counted") return l.counted ?? -1e9;
    if (k === "ecart") return ecartDe(l);
    return "";
  };
  const niveaux = [1, 2, 3].map((n) => ({ k: sp[`tri${n}`] ?? "", dir: sp[`sens${n}`] === "desc" ? -1 : 1 })).filter((x) => x.k);
  if (niveaux.length) {
    const cmp = (a: string | number, b: string | number) => (typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), "fr", { numeric: true }));
    inv = { ...inv, lines: [...inv.lines].sort((a, b) => { for (const n of niveaux) { const c = cmp(valTri(a, n.k), valTri(b, n.k)); if (c) return c * n.dir; } return 0; }) };
  }
  if (niveaux.length) infos0.push(["Tri", niveaux.map((n) => `${({ sku: "code", name: "désignation", category: "catégorie", famille: "famille", expected: "théorique", counted: "compté", ecart: "écart" } as Record<string, string>)[n.k]} ${n.dir > 0 ? "↑" : "↓"}`).join(", ")]);
  // Bases de valorisation cochées (GYL 12 déc.) : une colonne de prix et de valeur par base, au prix de la date de l'inventaire ; sans valeur pour un article, repli sur le prix d'achat de la fiche.
  const choisies = [...new Set(f.getAll("base").map(String))].filter(estMethodeValo);
  const bases: MethodeValo[] = choisies.length ? choisies : ["pr"];
  const unitesV = etat === "comptage" ? new Map<string, Record<MethodeValo, number | null>>() : new Map((await valorisationArticles(tenant.id, { date: inv.dateInventaire ?? undefined })).map((a) => [a.id, a.unit]));
  const repli = new Map<MethodeValo, Set<string>>(bases.map((b) => [b, new Set<string>()]));
  const cout = (id: string, b: MethodeValo) => {
    const v = unitesV.get(id)?.[b];
    if (v != null) return v;
    repli.get(b)!.add(id);
    return par.get(id)?.costCents ?? 0;
  };
  const court = (b: MethodeValo) => METHODES_COURTES[b];
  const famille = (id: string) => { const p = par.get(id); const v = p && typeof p.profile.famille === "string" ? p.profile.famille.trim() : ""; return v || "Sans famille"; };
  const eur = (c: number) => (c / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
  const qte = (n: number) => n.toLocaleString("fr-FR");
  const retenu = (l: LigneInv) => (l.counted === null ? l.expected + (l.mvt ?? 0) : Math.max(0, l.counted + (l.mvt ?? 0)));
  const jour = inv.dateInventaire ? inv.dateInventaire.split("-").reverse().join("/") : "";
  const infos: [string, string][] = [["Inventaire", `I${pad(inv.number)} · ${inv.type === "total" ? "total" : "tournant"}`], ...(inv.etablissement ? [["Établissement", inv.etablissement], ["Dépôts", listeDepots(inv.depot).join(", ") || "tous"]] as [string, string][] : []), ["Date", jour], ["Libellé", inv.label], ["Statut", inv.status === "valide" ? "Validé" : inv.status === "abandonne" ? "Abandonné" : "En cours"]];
  infos.push(...infos0);
  if (critere || statut) infos.push(["Sélection", `${inv.lines.length} article(s) sur ${inv0.lines.length}`]);
  const infoBase = () => { if (etat !== "comptage") for (const b of bases) { const n = repli.get(b)!.size; infos.push([`Base : ${METHODES_VALO[b]}`, (inv.dateInventaire ? `prix au ${jour}` : "prix actuels") + (n ? ` (${n} article${n > 1 ? "s" : ""} sans cette valeur : prix d'achat de la fiche)` : "")]); } };
  let rapport: Parameters<typeof enregistrerRapport>[1];
  if (etat === "comptage") {
    const lignes = [...inv.lines].sort((a, b) => niveaux.length ? 0 : (a.category ?? "").localeCompare(b.category ?? "", "fr") || a.name.localeCompare(b.name, "fr"));
    rapport = { titre: `Feuille de comptage I${pad(inv.number)}`, par: user.name, infos, compteurs: [["Articles", lignes.length]], sections: [{ titre: "Articles à compter", colonnes: ["Réf.", "Article", "Catégorie", "Stock théorique", "Compté"], num: [3], lignes: lignes.map((l) => [l.sku ?? "", l.name, l.category ?? "", qte(l.expected), "........."]) }] };
  } else if (etat === "ecarts") {
    // Écarts valorisés : écart × prix de chaque base cochée ; totaux positif, négatif et net par base.
    const comptes = inv.lines.filter((l) => l.counted !== null);
    const ec = comptes.filter((l) => l.counted !== l.expected).map((l) => {
      const e = Math.round(((l.counted ?? 0) - l.expected) * 1000) / 1000;
      const u = bases.map((b) => cout(l.productId, b));
      return { l, e, u, v: u.map((x) => Math.round(e * x)) };
    }).sort((a, b) => (niveaux.length ? 0 : Math.abs(b.v[0]) - Math.abs(a.v[0])));
    const somme = (i: number, signe: 1 | -1) => ec.reduce((a, x) => a + (signe * x.v[i] > 0 ? x.v[i] : 0), 0);
    const colonnes = ["Réf.", "Article", "Théorique", "Compté", "Écart", ...bases.flatMap((b) => [`Prix ${court(b)}`, `Valeur ${court(b)}`])];
    rapport = {
      titre: `État des écarts valorisés I${pad(inv.number)}`, par: user.name, infos,
      compteurs: [["Articles", inv.lines.length], ["Comptés", comptes.length], ["Avec écart", ec.length], ...bases.flatMap((b, i) => [[`Écarts positifs ${court(b)}`, eur(somme(i, 1))], [`Écarts négatifs ${court(b)}`, eur(somme(i, -1))], [`Écart net ${court(b)}`, eur(somme(i, 1) + somme(i, -1))]] as [string, string][])],
      sections: [{
        titre: "Écarts", colonnes, num: colonnes.map((_, i) => i).filter((i) => i >= 2),
        lignes: ec.map((x) => [x.l.sku ?? "", x.l.name, qte(x.l.expected), qte(x.l.counted ?? 0), qte(x.e), ...bases.flatMap((_, i) => [eur(x.u[i]), eur(x.v[i])])]),
        total: ["", "Total", "", "", qte(ec.reduce((a, x) => a + x.e, 0)), ...bases.flatMap((_, i) => ["", eur(ec.reduce((a, x) => a + x.v[i], 0))])],
      }],
      notes: [`Valeur de chaque écart = écart × prix de la base${inv.dateInventaire ? `, au ${jour}` : ""}.`],
    };
  } else if (etat === "valorisation") {
    // Valorisation avant / après par famille, une triple colonne (avant, après, écart) par base cochée.
    type G = { n: number; avant: number[]; apres: number[] };
    const vide = (): G => ({ n: 0, avant: bases.map(() => 0), apres: bases.map(() => 0) });
    const g = new Map<string, G>();
    for (const l of inv.lines) {
      const k = famille(l.productId); const x = g.get(k) ?? vide();
      x.n++;
      bases.forEach((b, i) => { const u = cout(l.productId, b); x.avant[i] += Math.round(l.expected * u); x.apres[i] += Math.round(retenu(l) * u); });
      g.set(k, x);
    }
    const tot = vide();
    for (const x of g.values()) { tot.n += x.n; bases.forEach((_, i) => { tot.avant[i] += x.avant[i]; tot.apres[i] += x.apres[i]; }); }
    const cellules = (x: G) => bases.flatMap((_, i) => [eur(x.avant[i]), eur(x.apres[i]), eur(x.apres[i] - x.avant[i])]);
    const colonnes = ["Famille", "Articles", ...bases.flatMap((b) => [`Avant ${court(b)}`, `Après ${court(b)}`, `Écart ${court(b)}`])];
    rapport = {
      titre: `Valorisation de l'inventaire I${pad(inv.number)}`, par: user.name, infos,
      compteurs: bases.flatMap((b, i) => [[`Valeur avant ${court(b)}`, eur(tot.avant[i])], [`Valeur après ${court(b)}`, eur(tot.apres[i])], [`Écart de valeur ${court(b)}`, eur(tot.apres[i] - tot.avant[i])]] as [string, string][]),
      sections: [{ titre: "Par famille", colonnes, num: colonnes.map((_, i) => i).filter((i) => i >= 1), lignes: [...g.entries()].sort((a, b) => a[0].localeCompare(b[0], "fr")).map(([k, x]) => [k, x.n, ...cellules(x)]), total: ["Total", tot.n, ...cellules(tot)] }],
      notes: ["« Après » = quantité comptée (articles non comptés : quantité théorique)."],
    };
  } else redirect(`${retour}?err=choix`);
  infoBase();
  const rid = await enregistrerRapport(tenant.id, rapport);
  redirect(lienRapport(rid, retour));
}

async function stocksActuels(tenantId: string, ids: string[], depots: string[] = []) {
  if (!ids.length) return new Map<string, number>();
  if (depots.length) return new Map([...(await stockDesDepots(tenantId, ids, depots)).entries()].map(([id, v]) => [id, v.cumul] as const));
  const rows = await db.select({ id: schema.products.id, stock: schema.products.stock }).from(schema.products).where(and(eq(schema.products.tenantId, tenantId), inArray(schema.products.id, ids)));
  return new Map(rows.map((r) => [r.id, r.stock ?? 0]));
}

/**
 * Import d'un comptage fait avec un outil externe (GYL 10 déc.) : fichier CSV ou Excel, code (code-barres, référence ou autre code)
 * et quantité. « Remplacer » écrase le compté, « Ajouter » cumule ; un article hors liste y est ajouté. Rapport des lignes non reconnues.
 */
export async function importerInventaire(f: FormData) {
  const { user, tenant } = await requireManager();
  const id = str(f, "id");
  const back = `/app/stock/inventaires/fiche?id=${id}`;
  const inv = await db.query.inventories.findFirst({ where: and(eq(schema.inventories.id, id), eq(schema.inventories.tenantId, tenant.id)) });
  if (!inv || inv.status !== "en_cours") redirect("/app/stock/inventaires");
  const file = f.get("fichier");
  if (!(file instanceof File) || !file.size) redirect(`${back}&err=fichier`);
  let t: string[][] = [];
  try { t = await lireTableur(file); } catch { redirect(`${back}&err=format`); }
  t = t.filter((r) => r.some((c) => String(c ?? "").trim()));
  if (!t.length) redirect(`${back}&err=vide`);
  // Colonnes : en-tête reconnu (code / ean / réf…, qté / quantité…) sinon 1re colonne = code, 2e = quantité.
  const norm = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const h = t[0].map((c) => norm(String(c ?? "")));
  let ic = h.findIndex((c) => /^(code|ean|gencod|code.?barre|ref|reference|sku|article)/.test(c));
  let iq = h.findIndex((c) => /^(qte|qty|quantite|compte|stock)/.test(c));
  const entete = ic >= 0 || iq >= 0;
  if (ic < 0) ic = 0;
  if (iq < 0) iq = ic === 0 ? 1 : 0;
  const donnees = entete ? t.slice(1) : t;
  const prods = await db.query.products.findMany({ where: eq(schema.products.tenantId, tenant.id), columns: { id: true, name: true, sku: true, stock: true, profile: true, attributes: true, categoryId: true } });
  const parCode = new Map<string, (typeof prods)[number]>();
  for (const p of prods) {
    const { ean, codes } = codesArticle(p.profile as Record<string, unknown>, p.attributes as Record<string, unknown>);
    for (const c of [p.sku, ean, ...codes]) if (c && String(c).trim()) parCode.set(String(c).trim().toLowerCase(), p);
  }
  const cats = await db.query.categories.findMany({ where: eq(schema.categories.tenantId, tenant.id), columns: { id: true, name: true } });
  const catNom = new Map(cats.map((c) => [c.id, c.name]));
  const ajouter = str(f, "mode") === "ajouter";
  const lines = inv.lines.map((l) => ({ ...l }));
  const deja = new Set<string>();
  const rejets: (string | number)[][] = [], lus: (string | number)[][] = [];
  let ajoutes = 0;
  donnees.forEach((r, i) => {
    const ligne = i + 1 + (entete ? 1 : 0);
    const code = String(r[ic] ?? "").trim();
    const brut = String(r[iq] ?? "").replace(/\s/g, "");
    const q = num(brut);
    if (!code) return void rejets.push([ligne, "", "Code vide"]);
    if (!/^\d+([.,]\d+)?$/.test(brut)) return void rejets.push([ligne, code, "Quantité invalide"]);
    const p = parCode.get(code.toLowerCase());
    if (!p) return void rejets.push([ligne, code, "Article inconnu"]);
    if (p.stock === null) return void rejets.push([ligne, code, "Article non suivi en stock"]);
    let l = lines.find((x) => x.productId === p.id);
    if (!l) {
      l = { productId: p.id, name: p.name, sku: p.sku, category: p.categoryId ? catNom.get(p.categoryId) ?? null : null, expected: p.stock ?? 0, counted: null };
      lines.push(l); ajoutes++;
    }
    // « Ajouter » cumule (plusieurs zones comptées) ; « Remplacer » : la 1re occurrence du fichier remplace, les suivantes cumulent.
    l.counted = ajouter || deja.has(p.id) ? Math.round(((l.counted ?? 0) + q) * 1000) / 1000 : q;
    l.importe = true;
    deja.add(p.id);
    lus.push([ligne, code, p.name, q]);
  });
  await db.update(schema.inventories).set({ lines }).where(eq(schema.inventories.id, id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "import", message: `Inventaire I${pad(inv.number)} : comptage importé (${lus.length} ligne(s), ${rejets.length} rejetée(s)) — fichier ${file.name}` });
  const rapport = await enregistrerRapport(tenant.id, {
    titre: `Import de comptage : inventaire I${pad(inv.number)}`, par: user.name,
    infos: [["Fichier", file.name], ["Inventaire", `I${pad(inv.number)} · ${inv.label}`], ["Mode", ajouter ? "Ajouter aux quantités comptées" : "Remplacer les quantités comptées"]],
    compteurs: [["Lignes lues", donnees.length], ["Reconnues", lus.length], ["Rejetées", rejets.length], ["Articles ajoutés à la liste", ajoutes]],
    sections: [
      { titre: "Lignes rejetées", colonnes: ["Ligne", "Code", "Motif"], num: [0], lignes: rejets },
      { titre: "Lignes reconnues", colonnes: ["Ligne", "Code", "Article", "Quantité"], num: [0, 3], lignes: lus },
    ],
  });
  revalidatePath("/app/stock", "layout");
  redirect(lienRapport(rapport, `${back}&ok=import`));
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
  const id = str(f, "id");
  if (id && !lines.length) redirect(`/app/achats/annonces/fiche?id=${id}&modifier=1&err=vide`);
  if (!lines.length) redirect(`${back}err=vide`);
  // Modification d'une annonce rien encore reçu (GYL 11 déc.).
  if (id) {
    const a0 = await db.query.annonces.findFirst({ where: and(eq(schema.annonces.id, id), eq(schema.annonces.tenantId, tenant.id)) });
    if (!a0 || a0.status !== "annoncee" || a0.lines.some((l) => l.recu)) redirect("/app/achats/modification");
    await db.update(schema.annonces).set({
      supplier: a0.orderId ? a0.supplier : supplier, reference: str(f, "reference").slice(0, 60) || null, expectedDate: str(f, "expectedDate") || null,
      note: str(f, "note").slice(0, 300) || null, infos: lireInfos(f), pied: lirePied(f), lines: lines.map((l) => ({ ...l, recu: 0 })),
    }).where(eq(schema.annonces.id, id));
    await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "stock", message: `Annonce de livraison AL${pad(a0.number)} modifiée (${lines.length} article(s))` });
    revalidatePath("/app/achats", "layout");
    redirect(str(f, "apres") === "fermer" ? `/app/achats/modification?ok=${encodeURIComponent(`Annonce AL${pad(a0.number)} modifiée.`)}` : `/app/achats/annonces/fiche?id=${id}&ok=${encodeURIComponent(`Annonce AL${pad(a0.number)} modifiée.`)}`);
  }
  const [r] = await db.select({ n: sql<number>`coalesce(max(${schema.annonces.number}), 0)::int` }).from(schema.annonces).where(eq(schema.annonces.tenantId, tenant.id));
  const number = (r?.n ?? 0) + 1;
  const [a] = await db.insert(schema.annonces).values({
    tenantId: tenant.id, number, orderId: order?.id ?? null, supplier, reference: str(f, "reference").slice(0, 60) || null,
    expectedDate: str(f, "expectedDate") || null, note: str(f, "note").slice(0, 300) || null, createdBy: user.name, infos: lireInfos(f), pied: lirePied(f),
    lines: lines.map((l) => ({ ...l, recu: 0 })),
  }).returning();
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "stock", message: `Annonce de livraison AL${pad(number)} : ${supplier}, ${lines.length} article(s)` });
  revalidatePath("/app/achats", "layout");
  redirect(apercuAchat("annonce", a.id, str(f, "apres") === "fermer" ? "/app/achats/annonces" : `/app/achats/annonces/fiche?id=${a.id}&ok=${encodeURIComponent(`Annonce AL${pad(number)} enregistrée : le stock bougera à la réception.`)}`));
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

/**
 * Dévalider un inventaire (GYL 12 déc.) : gérant seulement. Chaque mouvement d'écart généré à la validation est repris par un
 * mouvement inverse tracé (« Annulation… », jamais de suppression) ; seul l'écart de l'inventaire est retiré, les mouvements faits depuis
 * (ventes, réceptions…) sont conservés. L'inventaire repasse « en cours » avec ses lignes comptées, prêt à être corrigé puis revalidé :
 * à la revalidation les écarts sont recalculés sur le stock du moment et régénérés, sans doublon.
 */
export async function devaliderInventaire(f: FormData) {
  const { user, tenant } = await requireManager();
  const id = str(f, "id");
  const retour = `/app/stock/inventaires/fiche?id=${id}`;
  const inv = await db.query.inventories.findFirst({ where: and(eq(schema.inventories.id, id), eq(schema.inventories.tenantId, tenant.id)) });
  if (!inv || inv.status !== "valide") redirect(`${retour}&err=devalide`);
  const mvts = await mouvementsDeValidation(tenant.id, inv);
  // Passage à « en cours » d'abord (une seule dévalidation même en cas de double clic), puis les contre-mouvements.
  const pris = await db.update(schema.inventories).set({ status: "en_cours" }).where(and(eq(schema.inventories.id, inv.id), eq(schema.inventories.status, "valide"))).returning({ id: schema.inventories.id });
  if (!pris.length) redirect(`${retour}&err=devalide`);
  let n = 0;
  try {
    for (const m of mvts) {
      if (!m.quantity) continue;
      await addMovement({ tenantId: tenant.id, userId: user.id, productId: m.productId, type: m.quantity > 0 ? "sortie" : "entree", quantity: Math.abs(m.quantity), note: `Annulation de la validation de l'inventaire I${pad(inv.number)} (écart repris : ${m.quantity > 0 ? "-" : "+"}${Math.abs(m.quantity)})`, motif: "Dévalidation d'inventaire", depot: /\[dépôt ([^\]]+)\]/.exec(m.note ?? "")?.[1] });
      n++;
    }
  } catch (e) {
    await db.update(schema.inventories).set({ status: "valide" }).where(eq(schema.inventories.id, inv.id));
    throw e;
  }
  await db.update(schema.inventories).set({ validatedAt: null, validatedBy: null }).where(eq(schema.inventories.id, inv.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "cloture", message: `Inventaire I${pad(inv.number)} dévalidé par ${user.name} : ${n} mouvement(s) d'écart annulé(s) par contre-mouvement` });
  revalidatePath("/app/stock", "layout");
  redirect(`${retour}&ok=devalide`);
}
