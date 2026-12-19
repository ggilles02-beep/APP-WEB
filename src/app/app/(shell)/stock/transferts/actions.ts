"use server";

import { lireInfos } from "@/lib/infos";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { TransfertLine } from "@/db/schema";
import { requireAction, requireManager } from "@/lib/auth";
import { lirePreference } from "@/app/app/preferences-actions";
import { etabTravail, fournisseursDemande, peutTraiter } from "@/lib/transferts-demande";
import { addMovement } from "@/lib/stock";
import { logEvent } from "@/lib/events";
import { estFrontOffice } from "@/lib/poste";
import { deplacerNumeros, evt } from "@/lib/series";
import { ajusterDepot, calculerFacturation, depotsInfo, lireMode, prixCession, principalDe, reglagesTransferts, refFt, refTr } from "@/lib/transferts";

const num = (v: unknown) => {
  const n = Number(String(v ?? "").replace(",", ".").replace(/\s/g, ""));
  return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : 0;
};
const fiche = (id: string, q = "") => `/app/stock/transferts/fiche?id=${id}${q ? "&" + q : ""}`;

async function charger(tenantId: string, id: string) {
  const t = await db.query.transferts.findFirst({ where: and(eq(schema.transferts.id, id), eq(schema.transferts.tenantId, tenantId)) });
  if (!t) redirect("/app/stock/transferts?err=" + encodeURIComponent("Transfert introuvable"));
  return t;
}

/** Sortie du dépôt de départ : le stock passe « en transit ». */
async function emettreLignes(tenantId: string, principal: string, depot: string, lines: TransfertLine[], ref = "", par = "") {
  await db.transaction(async (tx) => {
    for (const l of lines) await ajusterDepot(tx, tenantId, principal, l.productId, depot, -l.qty);
    for (const l of lines) if (l.series?.length) await deplacerNumeros(tx, tenantId, l.productId, l.series, { statut: "transit", depot }, evt("transfert", ref, par, `Transfert ${ref} : départ de ${depot}`));
  });
}

/** Crée un transfert : « Émettre » sort le stock tout de suite, « Demander » attend la validation du dépôt de départ. */
export async function creerTransfert(f: FormData) {
  const { user, tenant } = await requireManager();
  const err = (m: string) => redirect(`/app/stock/transferts/fiche?err=${encodeURIComponent(m)}`);
  const depots = depotsInfo(tenant.settings);
  const de = String(f.get("de") ?? ""), vers = String(f.get("vers") ?? "");
  if (!depots.some((d) => d.code === de) || !depots.some((d) => d.code === vers)) err("Choisis le dépôt de départ et le dépôt d'arrivée.");
  if (de === vers) err("Le dépôt de départ et le dépôt d'arrivée doivent être différents.");
  const ids = f.getAll("line_product").map(String);
  const qtys = f.getAll("line_qty");
  const saisies = ids.map((id, i) => ({ id, qty: num(qtys[i]) })).filter((l) => l.id && l.qty > 0);
  if (!saisies.length) err("Indique au moins un article et une quantité.");
  const prods = await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenant.id), inArray(schema.products.id, saisies.map((l) => l.id))) });
  const byId = new Map(prods.map((p) => [p.id, p]));
  // Prix de cession calculé à la création (Stock › Transferts › Prix de transfert) et gardé sur la ligne.
  const reg = reglagesTransferts(tenant.settings);
  const etabArrivee = depots.find((d) => d.code === vers)?.etablissement ?? "";
  const lines: TransfertLine[] = saisies.filter((l) => byId.has(l.id)).map((l) => {
    const p = byId.get(l.id)!;
    return { productId: p.id, name: p.name, sku: p.sku, dimension: (p.variant?.values ?? []).join(" / "), qty: l.qty, prixCents: prixCession(reg, p as never, etabArrivee), vatRate: reg.tva === "exoneree" ? 0 : p.vatRate };
  });
  const emettre = String(f.get("mode")) !== "demande";
  const [r] = await db.select({ n: sql<number>`coalesce(max(${schema.transferts.number}), 0)::int` }).from(schema.transferts).where(eq(schema.transferts.tenantId, tenant.id));
  const number = (r?.n ?? 0) + 1;
  const [t] = await db.insert(schema.transferts).values({
    tenantId: tenant.id, number, depotFrom: de, depotTo: vers, status: emettre ? "emis" : "demande", lines,
    note: String(f.get("note") ?? "").trim() || null, createdBy: user.name, infos: lireInfos(f),
    ...(emettre ? { emisLe: new Date(), emisPar: user.name } : {}),
  }).returning();
  if (emettre) await emettreLignes(tenant.id, principalDe(tenant.settings), de, lines);
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "stock", message: `Transfert ${refTr(number)} ${emettre ? "émis" : "demandé"} : ${de} → ${vers}, ${lines.length} ligne(s)` });
  revalidatePath("/app/stock", "layout");
  redirect(fiche(t.id, "ok=" + encodeURIComponent(emettre ? `Transfert ${refTr(number)} émis : la marchandise est en transit vers ${vers}.` : `Demande de transfert ${refTr(number)} enregistrée : le dépôt ${de} doit l'émettre.`)));
}

/** Le dépôt de départ valide une demande : le stock part en transit. */
export async function emettreTransfert(f: FormData) {
  const { user, tenant } = await requireManager();
  const t = await charger(tenant.id, String(f.get("id")));
  if (t.status !== "demande") redirect(fiche(t.id));
  await db.update(schema.transferts).set({ status: "emis", emisLe: new Date(), emisPar: user.name }).where(eq(schema.transferts.id, t.id));
  await emettreLignes(tenant.id, principalDe(tenant.settings), t.depotFrom, t.lines, refTr(t.number), user.name);
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "stock", message: `Transfert ${refTr(t.number)} émis` });
  revalidatePath("/app/stock", "layout");
  redirect(fiche(t.id, "ok=" + encodeURIComponent("Transfert émis : la marchandise est en transit.")));
}

/** Réception au dépôt d'arrivée, avec contrôle des quantités : un écart corrige le stock total (motif « Écart de transfert »). */
export async function recevoirTransfert(f: FormData) {
  const { user, tenant } = await requireManager();
  const t = await charger(tenant.id, String(f.get("id")));
  if (t.status !== "emis") redirect(fiche(t.id));
  const recus = f.getAll("recu");
  const lines = t.lines.map((l, i) => ({ ...l, recu: Math.max(0, recus[i] === undefined || String(recus[i]).trim() === "" ? l.qty : num(recus[i])) }));
  const ecart = lines.some((l) => l.recu !== l.qty);
  const principal = principalDe(tenant.settings);
  await db.update(schema.transferts).set({ status: ecart ? "ecart" : "recu", lines, recuLe: new Date(), recuPar: user.name }).where(eq(schema.transferts.id, t.id));
  await db.transaction(async (tx) => {
    for (const l of lines) await ajusterDepot(tx, tenant.id, principal, l.productId, t.depotTo, l.recu);
    for (const l of lines) if (l.series?.length) await deplacerNumeros(tx, tenant.id, l.productId, l.series, { statut: "stock", depot: t.depotTo }, evt("reception_transfert", refTr(t.number), user.name, `Transfert ${refTr(t.number)} : arrivée à ${t.depotTo}`));
  });
  for (const l of lines) {
    const d = Math.round((l.recu - l.qty) * 1000) / 1000;
    if (!d) continue;
    await addMovement({ tenantId: tenant.id, userId: user.id, productId: l.productId, type: d < 0 ? "sortie" : "entree", quantity: Math.abs(d), note: `Écart de transfert ${refTr(t.number)}`, piece: refTr(t.number), motif: "Écart de transfert" });
  }
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "stock", message: `Transfert ${refTr(t.number)} reçu${ecart ? " avec écart" : ""}` });
  revalidatePath("/app/stock", "layout");
  redirect(fiche(t.id, "ok=" + encodeURIComponent(ecart ? "Réception enregistrée avec écart : le stock a été corrigé." : "Réception enregistrée : le stock du dépôt d'arrivée est à jour.")));
}

/** Annule une demande, ou un transfert émis non reçu (le stock revient au dépôt de départ). */
export async function annulerTransfert(f: FormData) {
  const { user, tenant } = await requireManager();
  const t = await charger(tenant.id, String(f.get("id")));
  if (t.status !== "demande" && t.status !== "emis") redirect(fiche(t.id));
  await db.update(schema.transferts).set({ status: "annule" }).where(eq(schema.transferts.id, t.id));
  if (t.status === "emis") {
    const principal = principalDe(tenant.settings);
    await db.transaction(async (tx) => {
      for (const l of t.lines) await ajusterDepot(tx, tenant.id, principal, l.productId, t.depotFrom, l.qty);
      for (const l of t.lines) if (l.series?.length) await deplacerNumeros(tx, tenant.id, l.productId, l.series, { statut: "stock", depot: t.depotFrom }, evt("correction", refTr(t.number), user.name, `Transfert ${refTr(t.number)} annulé : retour à ${t.depotFrom}`));
    });
  }
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "stock", message: `Transfert ${refTr(t.number)} annulé` });
  revalidatePath("/app/stock", "layout");
  redirect(fiche(t.id, "ok=" + encodeURIComponent("Transfert annulé.")));
}

/** Prix de cession modifiés ligne par ligne (tant que le transfert n'est pas facturé). */
export async function modifierPrixTransfert(f: FormData) {
  const { user, tenant } = await requireManager();
  const t = await charger(tenant.id, String(f.get("id")));
  if (t.factureNumber || t.status === "annule") redirect(fiche(t.id));
  const prix = f.getAll("prix");
  const lines = t.lines.map((l, i) => {
    const v = String(prix[i] ?? "").trim();
    return v === "" ? l : { ...l, prixCents: Math.max(0, Math.round(num(v) * 100)) };
  });
  await db.update(schema.transferts).set({ lines }).where(eq(schema.transferts.id, t.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "stock", message: `Prix de cession du transfert ${refTr(t.number)} modifiés` });
  revalidatePath("/app/stock", "layout");
  redirect(fiche(t.id, "ok=" + encodeURIComponent("Prix de cession enregistrés.")));
}

/** Facture le transfert reçu (numérotation propre FT00001…), au prix de cession de chaque ligne. */
export async function facturerTransfert(f: FormData) {
  const { user, tenant } = await requireManager();
  const t = await charger(tenant.id, String(f.get("id")));
  if (!reglagesTransferts(tenant.settings).facturation) redirect(fiche(t.id, "err=" + encodeURIComponent("La facturation des transferts n'est pas activée (Stock › Transferts › Prix et facturation).")));
  if (t.factureNumber || (t.status !== "recu" && t.status !== "ecart")) redirect(fiche(t.id));
  const [r] = await db.select({ n: sql<number>`coalesce(max(${schema.transferts.factureNumber}), 0)::int` }).from(schema.transferts).where(eq(schema.transferts.tenantId, tenant.id));
  const n = (r?.n ?? 0) + 1;
  await db.update(schema.transferts).set({ factureNumber: n, factureLe: new Date(), facturePar: user.name }).where(and(eq(schema.transferts.id, t.id), sql`${schema.transferts.factureNumber} is null`));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "stock", message: `Transfert ${refTr(t.number)} facturé : FT${String(n).padStart(5, "0")}` });
  revalidatePath("/app/stock", "layout");
  redirect(fiche(t.id, "ok=" + encodeURIComponent(`Facture FT${String(n).padStart(5, "0")} créée.`)));
}

/** Réglages des prix de transfert et de la facturation. */
export async function enregistrerPrixTransferts(f: FormData) {
  const { user, tenant } = await requireManager();
  const base = (v: unknown) => (["achat", "revient", "vente"].includes(String(v)) ? String(v) : "achat") as "achat" | "revient" | "vente";
  const etabs = f.getAll("r_etab").map(String), fams = f.getAll("r_famille").map(String), bases = f.getAll("r_base"), coefs = f.getAll("r_coef"), remises = f.getAll("r_remise");
  const regles = etabs.map((e, i) => ({ etab: e, famille: fams[i] ?? "", base: base(bases[i]), coef: num(coefs[i]) || 1, remise: num(remises[i]) })).filter((x, i) => (x.etab || x.famille) && String(bases[i] ?? "") !== "");
  const s = structuredClone(tenant.settings);
  s.company ??= {};
  s.company.transferts = {
    facturation: f.get("facturation") === "on",
    tva: f.get("tva") === "exoneree" ? "exoneree" : "article",
    defaut: { base: base(f.get("base")), coef: num(f.get("coef")) || 1, remise: num(f.get("remise")) },
    regles,
  };
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: "Prix de transfert et facturation modifiés" });
  revalidatePath("/app", "layout");
  redirect("/app/stock/transferts/prix?ok=1");
}

/** Numéros de série transférés, choisis parmi ceux en stock au dépôt de départ (avant la réception). */
export async function choisirSeriesTransfert(f: FormData) {
  const { user, tenant } = await requireManager();
  const t = await charger(tenant.id, String(f.get("id")));
  if (t.status !== "demande" && t.status !== "emis") redirect(fiche(t.id));
  const ref = refTr(t.number);
  const lines: TransfertLine[] = [];
  for (const l of t.lines) {
    const choix = [...new Set(f.getAll(`s_${l.productId}`).map(String))].slice(0, Math.max(0, Math.floor(l.qty)));
    if (t.status === "emis") {
      const avant = l.series ?? [];
      const retires = avant.filter((x) => !choix.includes(x)), ajoutes = choix.filter((x) => !avant.includes(x));
      if (retires.length) await deplacerNumeros(db, tenant.id, l.productId, retires, { statut: "stock", depot: t.depotFrom }, evt("correction", ref, user.name, `Retiré du transfert ${ref}`));
      if (ajoutes.length) await deplacerNumeros(db, tenant.id, l.productId, ajoutes, { statut: "transit", depot: t.depotFrom }, evt("transfert", ref, user.name, `Transfert ${ref} : départ de ${t.depotFrom}`));
    }
    lines.push({ ...l, series: choix });
  }
  await db.update(schema.transferts).set({ lines }).where(eq(schema.transferts.id, t.id));
  revalidatePath("/app/stock", "layout");
  redirect(fiche(t.id, "ok=" + encodeURIComponent("Numéros de série enregistrés.")));
}

/** Facturation groupée : les transferts cochés, au tarif choisi ; une facture FT par établissement d'arrivée. Un transfert déjà facturé est refusé. */
export async function facturerSelection(f: FormData) {
  const { user, tenant } = await requireManager();
  const retour = (q: string) => redirect(`/app/stock/transferts/facturation?${q}`);
  if (!reglagesTransferts(tenant.settings).facturation) retour("err=" + encodeURIComponent("La facturation des transferts n'est pas activée (Stock › Transferts › Prix et facturation)."));
  const ids = f.getAll("t").map(String).filter(Boolean);
  const mode = lireMode(String(f.get("mode") ?? ""));
  const pct = num(f.get("pct"));
  const groupes = await calculerFacturation(tenant.id, tenant.settings, ids, mode, pct);
  const nb = groupes.reduce((a, g) => a + g.transferts.length, 0);
  if (!nb || nb !== ids.length) retour("err=" + encodeURIComponent("Sélection modifiée entre-temps : un transfert est déjà facturé ou n'est plus facturable. Refais l'aperçu."));
  const numeros: number[] = [];
  try {
    await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"ft:" + tenant.id}))`);
      const [r] = await tx.select({ n: sql<number>`coalesce(max(${schema.transferts.factureNumber}), 0)::int` }).from(schema.transferts).where(eq(schema.transferts.tenantId, tenant.id));
      let n = r?.n ?? 0;
      for (const g of groupes) {
        n += 1; numeros.push(n);
        for (const x of g.transferts) {
          const lines = x.t.lines.map((l, i) => ({ ...l, prixCents: x.lignes[i].prix, vatRate: x.lignes[i].vatRate }));
          const res = await tx.update(schema.transferts).set({ lines, factureNumber: n, factureLe: new Date(), facturePar: user.name })
            .where(and(eq(schema.transferts.id, x.t.id), sql`${schema.transferts.factureNumber} is null`)).returning({ id: schema.transferts.id });
          if (res.length !== 1) throw new Error("deja");
        }
      }
    });
  } catch {
    retour("err=" + encodeURIComponent("Un des transferts vient d'être facturé : rien n'a été enregistré. Refais l'aperçu."));
  }
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "stock", message: `Facturation de ${nb} transfert(s) : ${numeros.map(refFt).join(", ")}` });
  revalidatePath("/app/stock", "layout");
  retour("ok=" + numeros.join(","));
}

/** Demande de transfert d'un magasin : il réclame des articles à un autre établissement ou au dépôt central. Aucun stock ne bouge avant l'accord du dépôt qui expédie. */
export async function creerDemandeTransfert(f: FormData) {
  const { user, tenant, d } = await requireAction("demandeTransfert");
  const err = (m: string) => redirect(`/app/stock/transferts/demande?err=${encodeURIComponent(m)}`);
  const mien = etabTravail(tenant.settings, (await lirePreference("etablissement")) as string | null);
  const etabDemandeur = d.gerant && String(f.get("etab") ?? "") ? String(f.get("etab")) : mien;
  const depots = depotsInfo(tenant.settings);
  const vers = depots.find((x) => x.etablissement === etabDemandeur && x.principal)?.code ?? depots.find((x) => x.etablissement === etabDemandeur)?.code;
  if (!vers) err("Ton établissement n'a pas de dépôt : la demande ne peut pas être enregistrée.");
  const de = String(f.get("de") ?? "");
  if (!fournisseursDemande(tenant.settings, etabDemandeur, d.gerant).some((x) => x.code === de)) err("Choisis un dépôt auquel tu peux demander des articles.");
  const ids = f.getAll("line_product").map(String), qtys = f.getAll("line_qty");
  const saisies = ids.map((id, i) => ({ id, qty: num(qtys[i]) })).filter((l) => l.id && l.qty > 0);
  if (!saisies.length) err("Indique au moins un article et une quantité.");
  const prods = await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenant.id), inArray(schema.products.id, saisies.map((l) => l.id))) });
  const byId = new Map(prods.map((p) => [p.id, p]));
  const reg = reglagesTransferts(tenant.settings);
  const lines: TransfertLine[] = saisies.filter((l) => byId.has(l.id)).map((l) => {
    const p = byId.get(l.id)!;
    return { productId: p.id, name: p.name, sku: p.sku, dimension: (p.variant?.values ?? []).join(" / "), qty: l.qty, qtyDemandee: l.qty, prixCents: prixCession(reg, p as never, etabDemandeur), vatRate: reg.tva === "exoneree" ? 0 : p.vatRate };
  });
  const souhait = String(f.get("souhait") ?? "").trim();
  const [r] = await db.select({ n: sql<number>`coalesce(max(${schema.transferts.number}), 0)::int` }).from(schema.transferts).where(eq(schema.transferts.tenantId, tenant.id));
  const number = (r?.n ?? 0) + 1;
  const [t] = await db.insert(schema.transferts).values({
    tenantId: tenant.id, number, depotFrom: de, depotTo: vers!, status: "demande", lines,
    note: String(f.get("note") ?? "").trim() || null, createdBy: user.name,
    infos: { etablissement: etabDemandeur, demandeur: user.name, ...(/^\d{4}-\d{2}-\d{2}$/.test(souhait) ? { souhaitLe: souhait } : {}) },
  }).returning();
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "stock", message: `Demande de transfert ${refTr(number)} : ${vers} demande ${lines.length} ligne(s) à ${de}` });
  revalidatePath("/app/stock", "layout");
  const message = `Demande ${refTr(number)} envoyée à ${de} : elle attend son accord.`;
  if (await estFrontOffice(tenant.settings)) redirect("/app/stock/magasin/demandes?ok=" + encodeURIComponent(message));
  redirect(fiche(t.id, "ok=" + encodeURIComponent(message)));
}

/** Le dépôt qui expédie répond à une demande : accord (quantités éventuellement revues, 0 = ligne retirée) qui émet le transfert, ou refus motivé. */
export async function traiterDemande(f: FormData) {
  const { user, tenant, d } = await requireManager();
  const t = await charger(tenant.id, String(f.get("id")));
  if (t.status !== "demande") redirect(fiche(t.id));
  const mien = etabTravail(tenant.settings, (await lirePreference("etablissement")) as string | null);
  if (!peutTraiter(tenant.settings, t.depotFrom, mien, d.gerant)) redirect(fiche(t.id, "err=" + encodeURIComponent("Seul le dépôt qui expédie peut répondre à cette demande.")));
  const refuser = String(f.get("decision")) === "refuser";
  const accordes = f.getAll("accorde");
  const lines: TransfertLine[] = t.lines.map((l, i) => ({ ...l, qtyDemandee: l.qtyDemandee ?? l.qty, qty: refuser ? l.qty : Math.max(0, accordes[i] === undefined || String(accordes[i]).trim() === "" ? l.qty : num(accordes[i])) })).filter((l) => refuser || l.qty > 0);
  if (refuser || !lines.length) {
    const motif = String(f.get("motif") ?? "").trim() || (refuser ? "Refusée" : "Aucune quantité accordée");
    await db.update(schema.transferts).set({ status: "annule", infos: { ...t.infos, refus: motif, refusPar: user.name } }).where(eq(schema.transferts.id, t.id));
    await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "stock", message: `Demande de transfert ${refTr(t.number)} refusée : ${motif}` });
    revalidatePath("/app/stock", "layout");
    redirect(fiche(t.id, "ok=" + encodeURIComponent("Demande refusée : le magasin demandeur le voit dans sa liste.")));
  }
  await db.update(schema.transferts).set({ status: "emis", lines, emisLe: new Date(), emisPar: user.name }).where(eq(schema.transferts.id, t.id));
  await emettreLignes(tenant.id, principalDe(tenant.settings), t.depotFrom, lines, refTr(t.number), user.name);
  const revu = lines.length !== t.lines.length || lines.some((l) => l.qty !== l.qtyDemandee);
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "stock", message: `Demande ${refTr(t.number)} acceptée${revu ? " avec quantités modifiées" : ""} et transfert émis` });
  revalidatePath("/app/stock", "layout");
  redirect(fiche(t.id, "ok=" + encodeURIComponent(`Demande acceptée${revu ? " (quantités revues)" : ""} : la marchandise est en transit vers ${t.depotTo}.`)));
}
