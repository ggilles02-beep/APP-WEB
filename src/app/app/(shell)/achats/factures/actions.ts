"use server";
import { FUSEAU } from "@/lib/fuseau";

import { FUSEAU } from "@/lib/fuseau";
import { delaisFournisseurs, plusJours } from "@/lib/delai-fournisseur";
import { apercuAchat } from "@/lib/apercu";
import { lireInfos } from "@/lib/infos";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { FactureFournLine } from "@/db/schema";
import { requireManager } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { lireAffectation } from "@/lib/affectation";
import { TYPES_FF, estTypeFf, refFf, refPieceFf, resteAFacturer } from "@/lib/factures-fournisseurs";
import { calculPied, lirePied } from "@/lib/pied";
import { addMovement } from "@/lib/stock";
import { majPrixEntree } from "@/lib/reception";
import type { Pied } from "@/db/schema";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const jour = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");

/** Génère la facture fournisseur avec les quantités affectées des réceptions (la pièce n'existe qu'à la validation). */
export async function genererFactureFournisseur(f: FormData) {
  const { user, tenant } = await requireManager();
  const ids = str(f, "receptions").split(",").filter(Boolean);
  const back = `/app/achats/factures/fiche?receptions=${ids.join(",")}`;
  const recs = ids.length ? await db.query.receptions.findMany({ where: and(eq(schema.receptions.tenantId, tenant.id), inArray(schema.receptions.id, ids)) }) : [];
  if (!recs.length) redirect("/app/achats/generation");
  const supplier = recs[0].supplier;
  if (recs.some((r) => r.supplier !== supplier)) redirect(`${back}&err=${encodeURIComponent("Les réceptions doivent être du même fournisseur.")}`);
  const aff = lireAffectation(f, "aff", "prix");
  const prods = await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenant.id), inArray(schema.products.id, [...new Set(recs.flatMap((r) => r.lines.map((l) => l.productId)))])), columns: { id: true, vatRate: true } });
  const tva = new Map(prods.map((p) => [p.id, p.vatRate]));
  const lines: FactureFournLine[] = [];
  const majRecs = new Map<string, typeof recs[number]["lines"]>();
  for (const r of recs) {
    const nv = r.lines.map((l, i) => {
      const a = aff.get(`${r.id}:${i}`);
      if (!a) return l;
      const q = Math.min(a.qte, resteAFacturer(l));
      if (q <= 0) return l;
      lines.push({ productId: l.productId, name: l.name, qty: q, unitCostCents: a.prixCents ?? l.unitCostCents ?? 0, vatRate: tva.get(l.productId) ?? 2000, receptionId: r.id, ...(l.ecoCents ? { ecoCents: l.ecoCents } : {}) });
      return { ...l, facture: Math.round(((l.facture ?? 0) + q) * 1000) / 1000 };
    });
    majRecs.set(r.id, nv);
  }
  if (!lines.length) redirect(`${back}&err=${encodeURIComponent("Affecte au moins une quantité.")}`);
  const parTaux = new Map<number, number>();
  for (const l of lines) parTaux.set(l.vatRate, (parTaux.get(l.vatRate) ?? 0) + Math.round(l.qty * l.unitCostCents));
  // Pied de la facture (A1 de l'audit) : port, frais, taxes et éco-participation des réceptions, au prorata de ce qui est facturé ;
  // la remise globale n'est reprise que si toutes les réceptions ont la même.
  const pied: Pied = {};
  const remises = new Set(recs.map((r) => r.pied?.remisePct ?? 0));
  if (remises.size === 1 && [...remises][0] > 0) pied.remisePct = [...remises][0];
  for (const r of recs) {
    const bases = new Map<number, number>();
    for (const l of r.lines) bases.set(tva.get(l.productId) ?? 2000, (bases.get(tva.get(l.productId) ?? 2000) ?? 0) + Math.round(l.qty * (l.unitCostCents ?? 0)));
    const valRec = [...bases.values()].reduce((x, y) => x + y, 0);
    const valFact = lines.filter((l) => l.receptionId === r.id).reduce((x, l) => x + Math.round(l.qty * l.unitCostCents), 0);
    if (!valFact || !valRec) continue;
    const part = Math.min(1, valFact / valRec);
    const c = calculPied([...bases.entries()], r.pied ?? {});
    if (c.port) { pied.portCents = (pied.portCents ?? 0) + Math.round(c.port * part); pied.portTva = pied.portTva ?? r.pied?.portTva ?? 2000; }
    for (const k of ["frais", "taxes", "eco"] as const) {
      if (!c.frais[k]) continue;
      const cur = (pied.frais ??= {})[k] ?? { montantCents: 0, tva: r.pied?.frais?.[k]?.tva ?? 2000 };
      cur.montantCents = (cur.montantCents ?? 0) + Math.round(c.frais[k] * part);
      pied.frais[k] = cur;
    }
  }
  const tp = calculPied([...parTaux.entries()], pied);
  const ht = tp.htNet, tvaC = tp.tva;
  const date = jour(str(f, "date")) || new Date().toLocaleDateString("fr-CA", { timeZone: FUSEAU });
  const number = await prochainNumero(tenant.id, "facture");
  const ff = await db.transaction(async (tx) => {
    const [ff] = await tx.insert(schema.facturesFournisseurs).values({
      tenantId: tenant.id, number, supplier, supplierRef: str(f, "supplierRef").slice(0, 60) || null, date, dueDate: jour(str(f, "dueDate")) || plusJours(date, (await delaisFournisseurs(tenant.id, tenant.settings)).de(supplier)),
      lines, totalHtCents: ht, totalTvaCents: tvaC, totalTtcCents: ht + tvaC, sourceIds: recs.map((r) => r.id), note: str(f, "note").slice(0, 300) || null, createdBy: user.name, infos: lireInfos(f), pied,
    }).returning();
    for (const [id, l] of majRecs) await tx.update(schema.receptions).set({ lines: l }).where(eq(schema.receptions.id, id));
    return ff;
  });
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "stock", message: `Facture fournisseur ${refFf(number)} générée (${supplier}, ${lines.length} ligne(s))` });
  revalidatePath("/app/achats", "layout");
  redirect(apercuAchat("facture", ff.id, `/app/achats/factures/fiche?id=${ff.id}&ok=${encodeURIComponent(`Facture ${refFf(number)} générée.`)}`));
}

/** Facture payée, ou annulée (les quantités redeviennent à facturer sur les réceptions). */
export async function traiterFactureFournisseur(f: FormData) {
  const { user, tenant } = await requireManager();
  const ff = await db.query.facturesFournisseurs.findFirst({ where: and(eq(schema.facturesFournisseurs.id, str(f, "id")), eq(schema.facturesFournisseurs.tenantId, tenant.id)) });
  if (!ff || ff.status === "annulee") redirect("/app/achats/factures");
  const op = str(f, "op");
  if (op === "payee" && ff.status === "a_payer") await db.update(schema.facturesFournisseurs).set({ status: "payee", paidAt: new Date() }).where(eq(schema.facturesFournisseurs.id, ff.id));
  if (op === "annuler" && ff.status === "a_payer") {
    const recs = await db.query.receptions.findMany({ where: and(eq(schema.receptions.tenantId, tenant.id), inArray(schema.receptions.id, ff.sourceIds.length ? ff.sourceIds : ["00000000-0000-0000-0000-000000000000"])) });
    for (const r of recs) {
      const aRendre = new Map<string, number>();
      for (const l of ff.lines.filter((x) => x.receptionId === r.id)) aRendre.set(l.productId, (aRendre.get(l.productId) ?? 0) + l.qty);
      const nv = r.lines.map((l) => { const q = Math.min(l.facture ?? 0, aRendre.get(l.productId) ?? 0); aRendre.set(l.productId, (aRendre.get(l.productId) ?? 0) - q); return { ...l, facture: Math.round(((l.facture ?? 0) - q) * 1000) / 1000 }; });
      await db.update(schema.receptions).set({ lines: nv }).where(eq(schema.receptions.id, r.id));
    }
    // Règle de stock (GYL 11 déc.) : une facture sans réception avait fait entrer la marchandise, un retour (ou avoir sur stock) l'avait sortie.
    if (ff.type === "avoir_stock" || ff.type === "retour") await stockAvoir(tenant.id, user.id, ff.lines, "entree", `Annulation ${refPieceFf(ff.type, ff.number)} — ${ff.supplier}`, "Retour fournisseur", ff.infos?.etablissement);
    if (ff.type === "facture" && !ff.sourceIds.length && ff.lines.every((l) => !l.receptionId)) await stockAvoir(tenant.id, user.id, ff.lines, "sortie", `Annulation ${refPieceFf(ff.type, ff.number)} — ${ff.supplier}`, "Annulation de facture fournisseur", ff.infos?.etablissement);
    await db.update(schema.facturesFournisseurs).set({ status: "annulee" }).where(eq(schema.facturesFournisseurs.id, ff.id));
  }
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "stock", message: `${TYPES_FF[ff.type as "facture"]?.label ?? "Facture fournisseur"} ${refPieceFf(ff.type, ff.number)} : ${op === "payee" ? (ff.type === "facture" ? "payée" : "soldé") : "annulé(e)"}` });
  revalidatePath("/app/achats", "layout");
  redirect(`/app/achats/factures/fiche?id=${ff.id}&ok=1`);
}

async function prochainNumero(tenantId: string, type: string, tx: Pick<typeof db, "select"> = db) {
  const [c] = await tx.select({ n: sql<number>`coalesce(max(${schema.facturesFournisseurs.number}), 0)::int` }).from(schema.facturesFournisseurs)
    .where(and(eq(schema.facturesFournisseurs.tenantId, tenantId), eq(schema.facturesFournisseurs.type, type)));
  return (c?.n ?? 0) + 1;
}

/** Facture sans réception modifiée : entrée (ou sortie) de la différence de quantité par article. */
async function ajusterStockFacture(tenantId: string, userId: string, avant: FactureFournLine[], apres: FactureFournLine[], note: string, etab?: string | null) {
  const q = new Map<string, number>();
  for (const l of apres) q.set(l.productId, (q.get(l.productId) ?? 0) + l.qty);
  for (const l of avant) q.set(l.productId, (q.get(l.productId) ?? 0) - l.qty);
  const plus: FactureFournLine[] = [], moins: FactureFournLine[] = [];
  for (const [productId, d] of q) {
    const l = { productId, name: "", qty: Math.abs(Math.round(d * 1000) / 1000), unitCostCents: 0, vatRate: 0, receptionId: "" };
    if (d > 0) plus.push(l); else if (d < 0) moins.push(l);
  }
  await stockAvoir(tenantId, userId, plus, "entree", note, "Facture fournisseur", etab);
  await stockAvoir(tenantId, userId, moins, "sortie", note, "Facture fournisseur", etab);
}

/** Avoir sur stock : la marchandise rendue au fournisseur sort du stock (articles suivis seulement). */
async function stockAvoir(tenantId: string, userId: string, lines: FactureFournLine[], sens: "sortie" | "entree", note: string, motif = "Retour fournisseur", etab?: string | null, tx?: Parameters<typeof addMovement>[1]) {
  const ids = [...new Set(lines.map((l) => l.productId).filter(Boolean))];
  if (!ids.length) return;
  const suivis = await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenantId), inArray(schema.products.id, ids)), columns: { id: true, stock: true } });
  const ok = new Set(suivis.filter((x) => x.stock !== null).map((x) => x.id));
  for (const l of lines) if (ok.has(l.productId) && l.qty > 0) await addMovement({ tenantId, userId, productId: l.productId, type: sens, quantity: l.qty, note, motif, etabDepot: etab }, tx);
}

/**
 * Facture ou avoir fournisseur saisi directement à la ligne (GYL, 9 déc. : « je ne peux pas saisir une facture fournisseur »,
 * puis « rajouter avoir sur stock et financier »). Avoir sur stock : sortie de stock ; avoir financier : aucun mouvement.
 */
export async function creerFactureDirecte(f: FormData) {
  const { user, tenant } = await requireManager();
  const type = estTypeFf(str(f, "type")) ? (str(f, "type") as keyof typeof TYPES_FF) : "facture";
  const back = str(f, "id") ? `/app/achats/factures/fiche?id=${str(f, "id")}&modifier=1` : `/app/achats/saisie?type=${type}`;
  const supplier = str(f, "supplier").slice(0, 80);
  if (!supplier) redirect(`${back}&err=${encodeURIComponent("Indique le fournisseur.")}`);
  const num = (v: unknown) => { const x = Number(String(v ?? "").replace(",", ".").replace(/\s/g, "")); return Number.isFinite(x) ? x : 0; };
  const ids = f.getAll("line_product").map(String), qtys = f.getAll("line_qty"), costs = f.getAll("line_cost"), ecos = f.getAll("line_eco");
  const brutes = ids.map((id, i) => ({ id, qty: Math.round(num(qtys[i]) * 1000) / 1000, cost: Math.round(num(costs[i]) * 100), eco: Math.round(num(ecos[i]) * 100) })).filter((l) => l.id && l.qty > 0);
  if (!brutes.length) redirect(`${back}&err=${encodeURIComponent("Indique au moins un article et une quantité.")}`);
  const prods = await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenant.id), inArray(schema.products.id, brutes.map((l) => l.id))), columns: { id: true, name: true, vatRate: true } });
  const by = new Map(prods.map((p) => [p.id, p]));
  const lines: FactureFournLine[] = brutes.filter((l) => by.has(l.id)).map((l) => ({ productId: l.id, name: by.get(l.id)!.name, qty: l.qty, unitCostCents: l.cost, vatRate: by.get(l.id)!.vatRate, receptionId: "", ...(l.eco > 0 ? { ecoCents: l.eco } : {}) }));
  const parTaux = new Map<number, number>();
  for (const l of lines) parTaux.set(l.vatRate, (parTaux.get(l.vatRate) ?? 0) + Math.round(l.qty * l.unitCostCents));
  const pied = lirePied(f);
  const t = calculPied([...parTaux.entries()], pied);
  const date = jour(str(f, "date")) || new Date().toLocaleDateString("fr-CA", { timeZone: FUSEAU });
  // Modification d'une facture ou d'un avoir financier saisi à la ligne, non payé (GYL 11 déc.).
  const idModif = str(f, "id");
  if (idModif) {
    const f0 = await db.query.facturesFournisseurs.findFirst({ where: and(eq(schema.facturesFournisseurs.id, idModif), eq(schema.facturesFournisseurs.tenantId, tenant.id)) });
    if (!f0 || f0.status !== "a_payer" || f0.type === "avoir_stock" || f0.type === "retour" || f0.lines.some((l) => l.receptionId)) redirect("/app/achats/modification");
    // Facture sans réception : le stock suit la correction des quantités (entrée de la différence).
    if (f0.type === "facture") await ajusterStockFacture(tenant.id, user.id, f0.lines, lines, `${refPieceFf(f0.type, f0.number)} modifiée — ${supplier}`, f0.infos?.etablissement);
    await db.update(schema.facturesFournisseurs).set({
      supplier, supplierRef: str(f, "supplierRef").slice(0, 60) || null, date, dueDate: jour(str(f, "dueDate")) || plusJours(date, (await delaisFournisseurs(tenant.id, tenant.settings)).de(supplier)),
      lines, totalHtCents: t.htNet, totalTvaCents: t.tva, totalTtcCents: t.ttc, note: str(f, "note").slice(0, 300) || null, infos: lireInfos(f), pied,
    }).where(eq(schema.facturesFournisseurs.id, f0.id));
    const r0 = refPieceFf(f0.type, f0.number);
    await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "stock", message: `${TYPES_FF[f0.type as "facture"]?.label ?? "Facture fournisseur"} ${r0} modifié(e) (${supplier}, ${lines.length} ligne(s))` });
    revalidatePath("/app/achats", "layout");
    redirect(str(f, "apres") === "fermer" ? `/app/achats/modification?ok=${encodeURIComponent(`${r0} modifié(e).`)}` : `/app/achats/factures/fiche?id=${f0.id}&ok=${encodeURIComponent(`${r0} modifié(e).`)}`);
  }
  // Tout ou rien (A6 de l'audit) : pièce, mouvements de stock et prix dans une seule transaction.
  const { ff, number, ref, doublon } = await db.transaction(async (tx) => {
    const number = await prochainNumero(tenant.id, type, tx);
    const origine = str(f, "depuis");
    const [ff] = await tx.insert(schema.facturesFournisseurs).values({
      tenantId: tenant.id, type, number, supplier, supplierRef: str(f, "supplierRef").slice(0, 60) || null, date, dueDate: jour(str(f, "dueDate")) || plusJours(date, (await delaisFournisseurs(tenant.id, tenant.settings)).de(supplier)),
      lines, totalHtCents: t.htNet, totalTvaCents: t.tva, totalTtcCents: t.ttc, sourceIds: origine ? [origine] : [], note: str(f, "note").slice(0, 300) || null, createdBy: user.name, infos: lireInfos(f), pied,
    }).returning();
    const ref = refPieceFf(type, number);
    // Règle de stock (GYL 11 déc.) : seuls réception et facture font entrer la marchandise (facture sans réception : ici),
    // le retour fournisseur la sort. Un avoir tiré d'un retour ne touche plus au stock (déjà sorti) et solde le retour.
    const src0 = origine ? await tx.query.facturesFournisseurs.findFirst({ where: and(eq(schema.facturesFournisseurs.id, origine), eq(schema.facturesFournisseurs.tenantId, tenant.id)) }) : undefined;
    if (type === "retour" || (type === "avoir_stock" && src0?.type !== "retour")) await stockAvoir(tenant.id, user.id, lines, "sortie", `${TYPES_FF[type].court} ${ref} — ${supplier}`, "Retour fournisseur", ff.infos?.etablissement, tx);
    // A2 de l'audit : comme une réception, la facture saisie sans réception met à jour dernier prix d'achat et prix moyen pondéré (avant l'entrée du stock).
    let doublon = "";
    if (type === "facture") {
      for (const l of lines) await majPrixEntree(tenant.id, l.productId, l.qty, l.unitCostCents, false, tx);
      const depuis = new Date(Date.now() - 90 * 86400000);
      const recentes = await db.query.receptions.findMany({ where: and(eq(schema.receptions.tenantId, tenant.id), eq(schema.receptions.supplier, supplier), sql`${schema.receptions.createdAt} > ${depuis}`), columns: { number: true, lines: true } });
      const idsF = new Set(lines.map((l) => l.productId));
      const memes = recentes.filter((r) => r.lines.some((l) => idsF.has(l.productId)));
      if (memes.length) doublon = ` Attention : ${memes.length > 1 ? "des réceptions récentes" : "une réception récente"} (${memes.slice(0, 3).map((r) => "R" + String(r.number).padStart(5, "0")).join(", ")}) du même fournisseur contient ces articles : le stock est entré deux fois si elles se recoupent.`;
    }
    if (type === "facture") await stockAvoir(tenant.id, user.id, lines, "entree", `Facture ${ref} — ${supplier}`, "Facture fournisseur", ff.infos?.etablissement, tx);
    if (src0?.type === "retour" && (type === "avoir_stock" || type === "avoir")) await tx.update(schema.facturesFournisseurs).set({ status: "payee", paidAt: new Date() }).where(eq(schema.facturesFournisseurs.id, src0.id));
    return { ff, number, ref, doublon };
  });
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "stock", message: `${TYPES_FF[type].label} ${ref} saisi(e) (${supplier}, ${lines.length} ligne(s))` });
  revalidatePath("/app/achats", "layout");
  revalidatePath("/app/stock", "layout");
  redirect(apercuAchat("facture", ff.id, str(f, "apres") === "fermer" ? "/app/achats/factures" : `/app/achats/factures/fiche?id=${ff.id}&ok=${encodeURIComponent(`${TYPES_FF[type].court} ${ref} enregistré(e).${doublon}`)}`));
}
