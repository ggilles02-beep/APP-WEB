import { FUSEAU } from "@/lib/fuseau";
import { reglage } from "@/lib/reglages-caisse";
import { refTicket } from "./numerotation-caisse";
import { libellePaiement } from "./modes-paiement";
import "server-only";
import { and, desc, eq, inArray, like, sql } from "drizzle-orm";
import { logEvent } from "./events";
import { db, schema } from "@/db";
import { getSaleDetail } from "./sale-detail";
import { caissesFor, PAYMENT_LABELS, formatVat, ticketModelFor, type TenantSettings } from "./metiers";
import { euros } from "./money";
import { conditionsGarantie, couper, libelleGarantie } from "./garanties";
import { socBool } from "./societe";

type Tenant = { id: string; name: string; settings: TenantSettings };

/** Vente, modèle de ticket de sa caisse et logo éventuel. */
/** Impressions du ticket journalisées (events type « ticket ») : la 1re est l'original, les suivantes des DUPLICATA. Le ticket et sa chaîne ne sont jamais modifiés. */
const marqueImpression = (ref: string) => `Ticket ${ref} · impression n° `;
export async function nbImpressions(tenantId: string, sale: Parameters<typeof refTicket>[0]) {
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.events).where(and(eq(schema.events.tenantId, tenantId), eq(schema.events.type, "ticket"), like(schema.events.message, `${marqueImpression(refTicket(sale))}%`)));
  return n;
}
/** Journalise une impression du ticket et renvoie son rang (1 = original, 2 et plus = DUPLICATA). */
export async function journaliserImpressionTicket(tenant: Tenant, user: { id: string; name: string }, sale: Parameters<typeof refTicket>[0]) {
  const rang = (await nbImpressions(tenant.id, sale)) + 1;
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "ticket", message: `${marqueImpression(refTicket(sale))}${rang}${rang > 1 ? " (DUPLICATA)" : ""}` });
  return rang;
}
/** Texte du marquage d'une réimpression (vide pour l'original). */
export const texteDuplicata = (rang: number) => (rang > 1 ? `DUPLICATA n° ${rang} · ${new Date().toLocaleDateString("fr-FR", { timeZone: FUSEAU })}` : "");

export async function loadTicket(tenant: Tenant, id: string, rang?: number) {
  const d = await getSaleDetail(tenant.id, id);
  if (!d) return null;
  const s = tenant.settings;
  const day = d.sale.dayId ? await db.query.days.findFirst({ where: and(eq(schema.days.tenantId, tenant.id), eq(schema.days.id, d.sale.dayId)) }) : undefined;
  const caisse = caissesFor(s).find((c) => (day ? c.code === day.caisseCode : c.label === d.sale.extra.caisse));
  const model = ticketModelFor(s, caisse);
  const logoUrl = model.showLogo && s.posLogo ? `/app/fichier/logo?v=${s.posLogo.version}` : null;
  // Garantie (GYL 16 déc.) : dates de fin sous les lignes garanties et conditions en pied (réglages Administration > Articles).
  const ids = [...new Set(d.lines.filter((l) => l.garantieMois && l.productId).map((l) => l.productId!))];
  const profils = new Map<string, Record<string, unknown>>();
  if (ids.length) for (const p of await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenant.id), inArray(schema.products.id, ids)), columns: { id: true, profile: true } })) profils.set(p.id, p.profile);
  // Code et libellé court des articles vendus (options d'impression « Référence article » et « Libellé article »).
  const tous = [...new Set(d.lines.map((l) => l.productId).filter((x): x is string => !!x))];
  const refs = new Map<string, { sku: string; court: string; barres: string }>();
  if (tous.length) for (const p of await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenant.id), inArray(schema.products.id, tous)), columns: { id: true, sku: true, profile: true } })) refs.set(p.id, { sku: p.sku ?? "", court: String(p.profile?.libelle2 ?? "").trim(), barres: String(p.profile?.codeBarre ?? "").trim() || String(p.profile?.autresCodes ?? "").trim().split(/[\s,;]+/)[0] || "" });
  const garantieTicket = socBool(s, "articles", "garantieTicket");
  const conditions = garantieTicket ? conditionsGarantie(s, d.lines, profils) : [];
  // Options d'impression de la fiche caisse (onglet Ticket de caisse) : heure, détail de TVA, détail des remises.
  const aff = { heure: reglage<boolean>(caisse?.prefs, "affHeure") !== false, taxes: reglage<boolean>(caisse?.prefs, "affTaxes") !== false, remises: reglage<boolean>(caisse?.prefs, "optDetailRemises") !== false,
    codeClient: reglage<boolean>(caisse?.prefs, "optCodeClient") !== false, adresseClient: reglage<boolean>(caisse?.prefs, "optAdresseClient") !== false,
    codeArticle: reglage<boolean>(caisse?.prefs, "optCodeArticle") !== false, barresArticle: reglage<boolean>(caisse?.prefs, "optCodeBarresArticle") === true, libelleCourt: String(reglage(caisse?.prefs, "optLibelle")) === "court" };
  const reimpression = await reimpressionPermise(tenant, caisse?.prefs, d.sale);
  // Rang d'impression affiché : celui de l'impression en cours (rang) ou, en simple consultation, celui de la prochaine impression.
  const rangAff = rang ?? (await nbImpressions(tenant.id, d.sale)) + 1;
  const duplicata = texteDuplicata(rangAff);
  return { ...d, caisse, model, logoUrl, aff, reimpression, duplicata, refs, garantieTicket, conditions, conditionsA4: conditionsGarantie(s, d.lines, profils) };
}

/** Réglage « Duplicata dernier ticket uniquement » : la réimpression n'est offerte que pour le dernier ticket de la caisse (chaîne NF525 inchangée). */
export async function reimpressionPermise(tenant: { id: string }, prefs: unknown, sale: { id: string; caisse: string }) {
  if (reglage<boolean>(prefs as never, "ticketDuplicata") !== true) return true;
  const [dernier] = await db.select({ id: schema.sales.id }).from(schema.sales).where(and(eq(schema.sales.tenantId, tenant.id), eq(schema.sales.caisse, sale.caisse))).orderBy(desc(schema.sales.createdAt)).limit(1);
  return !dernier || dernier.id === sale.id;
}

/** Libellé imprimé d'une ligne (court si l'option le demande et si l'article en a un) et ligne de référence. */
export function libelleLigne(t: { aff: { libelleCourt: boolean; codeArticle: boolean; barresArticle: boolean }; refs: Map<string, { sku: string; court: string; barres: string }> }, l: { label: string; productId?: string | null }) {
  const r = l.productId ? t.refs.get(l.productId) : undefined;
  return { label: t.aff.libelleCourt && r?.court ? r.court : l.label, ref: t.aff.codeArticle && r?.sku ? r.sku : "", barres: t.aff.barresArticle && r?.barres ? r.barres : "" };
}
/** Client du ticket : nom, code et adresse selon les options d'impression. */
export function clientLignes(t: { aff: { codeClient: boolean; adresseClient: boolean }; customer?: { name: string; code?: string | null; profile?: Record<string, string> | null } | null }) {
  const c = t.customer; if (!c) return null;
  const p = c.profile ?? {};
  const adresse = t.aff.adresseClient ? [p.address1, [p.zip, p.city].filter(Boolean).join(" ")].filter(Boolean).join(", ") : "";
  return { nom: c.name + (t.aff.codeClient && c.code ? ` (${c.code})` : ""), adresse };
}

/** Coordonnées imprimées sous l'en-tête. */
export function shopLines(s: TenantSettings): string[] {
  const shop = s.shop ?? {};
  const co = s.company?.coordonnees ?? {};
  return [
    shop.legalName, shop.address, co.address2, co.address3,
    shop.zip || shop.city ? `${shop.zip ?? ""} ${shop.city ?? ""}`.trim() : "",
    shop.phone ? `Tél. ${shop.phone}` : "", shop.siret ? `SIRET ${shop.siret}` : "", shop.vatNumber ? `TVA ${shop.vatNumber}` : "",
  ].filter((x): x is string => !!x);
}

// « etablissement » (GYL 10 déc.) sert aux listes par magasin, pas au ticket imprimé.
const HIDDEN = new Set(["points", "etablissement", "arrondi"]);
export const extraLines = (extra: Record<string, string>) =>
  Object.entries(extra).filter(([k]) => !HIDDEN.has(k)).map(([k, v]) => `${k.charAt(0).toUpperCase() + k.slice(1)} : ${v}`);

/** Ticket en texte brut (imprimante ESC/POS ou e-mail), sur `width` colonnes. */
export function ticketText(tenant: Tenant, t: NonNullable<Awaited<ReturnType<typeof loadTicket>>>, width = 48): string[] {
  const { sale, model } = t;
  const sp = (a: string, b: string) => {
    const room = width - b.length - 1;
    const left = a.length > room ? a.slice(0, room) : a;
    return left + " ".repeat(Math.max(1, width - left.length - b.length)) + b;
  };
  const e = (c: number) => euros(c).replace(/[  ]/g, " ");
  const sep = "-".repeat(width);
  const out: string[] = [];
  out.push(`^=**${model.header || tenant.name}`);
  for (const l of shopLines(tenant.settings)) out.push(`^${l}`);
  if (t.duplicata) out.push(`^=**${t.duplicata}`);
  out.push(sep, `Ticket N° ${refTicket(sale)}`, (t.aff.heure ? sale.createdAt.toLocaleString("fr-FR", { timeZone: FUSEAU }) : sale.createdAt.toLocaleDateString("fr-FR", { timeZone: FUSEAU })));
  if (model.showSeller && t.user) out.push(`Vendeur : ${t.user.name}`);
  const cl = clientLignes(t);
  if (model.showCustomer && cl) { out.push(`Client : ${cl.nom}`); if (cl.adresse) for (const a of couper(cl.adresse, width - 2)) out.push(`  ${a}`); }
  out.push(...extraLines(sale.extra), sep);
  for (const l of t.lines) {
    const ll = libelleLigne(t, l);
    // Code article, code-barres et libellé sur la même ligne (le libellé long continue sur la ligne suivante, rien n'est coupé).
    const tete = couper([ll.ref, ll.barres, ll.label].filter(Boolean).join(" "), width - e(l.totalCents).length - 1);
    out.push(sp(tete[0] ?? "", e(l.totalCents)), ...tete.slice(1).map((x) => `  ${x}`));
    out.push(`  ${l.quantity.toLocaleString("fr-FR")} x ${e(l.unitPriceCents)}${l.discountCents > 0 && t.aff.remises ? ` (remise -${e(l.discountCents)})` : ""}`);
    if (l.note) out.push(`  * ${l.note}`);
    if (t.garantieTicket) { const g = libelleGarantie(l); if (g) out.push(`  ${g}`); }
  }
  out.push(sep, "**" + sp("TOTAL TTC", e(sale.totalCents)));
  if (Number(sale.extra.arrondi)) out.push(sp("Arrondi espèces", `${Number(sale.extra.arrondi) > 0 ? "+" : "-"}${e(Math.abs(Number(sale.extra.arrondi)))}`));
  for (const p of t.payments) out.push(sp(libellePaiement(tenant.settings, p.method), e(p.amountCents)));
  if (sale.extra.points) out.push(`Points fidélité gagnés : ${sale.extra.points}`);
  if (model.showVatDetail && t.aff.taxes) {
    out.push(sep, sp("TVA          HT", "TVA"));
    for (const [rate, v] of Object.entries(t.vat)) out.push(sp(`${formatVat(Number(rate)).padEnd(8)} ${e(v.ht)}`, e(v.tva)));
  }
  if (t.conditions.length) { out.push(sep); for (const c of t.conditions) for (const l of couper(c, width - 2)) out.push(`^${l}`); }
  out.push(sep);
  for (const l of [model.footer || "", ...["msgL1", "msgL2", "msgL3"].map((k) => String(reglage(t.caisse?.prefs, k) ?? ""))].join("\n").split("\n")) if (l.trim()) out.push(`^${l}`);
  if (model.showHash) out.push(`^Empreinte : ${sale.hash.slice(0, 16)}`);
  return out;
}
