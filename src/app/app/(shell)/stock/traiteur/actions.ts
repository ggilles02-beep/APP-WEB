"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { besoinsDe, prochainNumero, prochainNumeroEvenement } from "@/lib/fabrication";
import { logEvent } from "@/lib/events";
import { todayParis } from "@/lib/encaissements";
import { creerDoc } from "@/lib/negoce-serveur";
import { naturesActives, refDoc, type TypeDoc } from "@/lib/negoce";

const nb = (v: FormDataEntryValue | null) => Number(String(v ?? "").replace(",", ".")) || 0;
const BASE = "/app/stock/traiteur";
async function ctx() {
  const c = await requireRight("gestion");
  if (!c.tenant.settings.modules.recettes || !c.ecrire) redirect("/app/stock");
  return c;
}
async function evt(tenantId: string, id: string) {
  const e = await db.query.evenementsTraiteur.findFirst({ where: and(eq(schema.evenementsTraiteur.id, id), eq(schema.evenementsTraiteur.tenantId, tenantId)) });
  if (!e) redirect(BASE);
  return e;
}

export async function creerEvenement(f: FormData) {
  const { user, tenant } = await ctx();
  const nom = String(f.get("nom") ?? "").trim().slice(0, 120);
  if (!nom) redirect(`${BASE}?err=nom`);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(f.get("date"))) ? String(f.get("date")) : todayParis();
  const client = String(f.get("clientId") ?? "");
  const number = await prochainNumeroEvenement(tenant.id);
  const [e] = await db.insert(schema.evenementsTraiteur).values({ tenantId: tenant.id, number, nom, dateEvenement: date, convives: Math.max(0, Math.round(nb(f.get("convives")))), clientId: /^[0-9a-f-]{36}$/.test(client) ? client : null, createdBy: user.name }).returning();
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "traiteur", message: `Événement ${number} créé` });
  redirect(`${BASE}/fiche?id=${e.id}`);
}

export async function modifierEvenement(f: FormData) {
  const { tenant } = await ctx();
  const e = await evt(tenant.id, String(f.get("id")));
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(f.get("date"))) ? String(f.get("date")) : e.dateEvenement;
  const client = String(f.get("clientId") ?? "");
  await db.update(schema.evenementsTraiteur).set({ nom: String(f.get("nom") ?? e.nom).trim().slice(0, 120) || e.nom, dateEvenement: date, convives: Math.max(0, Math.round(nb(f.get("convives")))), note: String(f.get("note") ?? "").slice(0, 500), clientId: /^[0-9a-f-]{36}$/.test(client) ? client : null }).where(eq(schema.evenementsTraiteur.id, e.id));
  revalidatePath(`${BASE}/fiche`);
  redirect(`${BASE}/fiche?id=${e.id}&ok=1`);
}

export async function ajouterLigne(f: FormData) {
  const { tenant } = await ctx();
  const e = await evt(tenant.id, String(f.get("id")));
  const productId = String(f.get("productId") ?? "");
  const p = await db.query.products.findFirst({ where: and(eq(schema.products.id, productId), eq(schema.products.tenantId, tenant.id)) });
  const qte = nb(f.get("qte"));
  if (!p || qte <= 0) redirect(`${BASE}/fiche?id=${e.id}&err=ligne`);
  const prixSaisi = String(f.get("prix") ?? "").trim();
  const prix = prixSaisi ? Math.round(nb(prixSaisi) * 100) : p.priceCents;
  const [m] = await db.select({ n: sql<number>`coalesce(max(position), -1)::int` }).from(schema.evenementLignes).where(eq(schema.evenementLignes.evenementId, e.id));
  await db.insert(schema.evenementLignes).values({ tenantId: tenant.id, evenementId: e.id, productId, qte, prixCents: prix, position: (m?.n ?? -1) + 1 });
  redirect(`${BASE}/fiche?id=${e.id}`);
}

export async function retirerLigne(f: FormData) {
  const { tenant } = await ctx();
  const e = await evt(tenant.id, String(f.get("id")));
  await db.delete(schema.evenementLignes).where(and(eq(schema.evenementLignes.id, String(f.get("ligne"))), eq(schema.evenementLignes.evenementId, e.id)));
  redirect(`${BASE}/fiche?id=${e.id}`);
}

export async function changerStatut(f: FormData) {
  const { tenant } = await ctx();
  const e = await evt(tenant.id, String(f.get("id")));
  const s = String(f.get("statut"));
  if (!["devis", "confirme", "realise", "annule"].includes(s)) redirect(`${BASE}/fiche?id=${e.id}`);
  await db.update(schema.evenementsTraiteur).set({ statut: s }).where(eq(schema.evenementsTraiteur.id, e.id));
  redirect(`${BASE}/fiche?id=${e.id}`);
}

/** Crée un ordre de fabrication pour chaque ligne qui a une fiche technique (date prévue = date de l'événement). */
export async function creerOrdresProduction(f: FormData) {
  const { user, tenant } = await ctx();
  const e = await evt(tenant.id, String(f.get("id")));
  const lignes = await db.select().from(schema.evenementLignes).where(eq(schema.evenementLignes.evenementId, e.id));
  let n = 0;
  for (const l of lignes) {
    try { await besoinsDe(tenant.id, l.productId, l.qte); } catch { continue; }
    const note = `Événement ${e.number}`.slice(0, 200);
    const deja = await db.query.ordresFabrication.findFirst({ where: and(eq(schema.ordresFabrication.tenantId, tenant.id), eq(schema.ordresFabrication.productId, l.productId), eq(schema.ordresFabrication.note, note), eq(schema.ordresFabrication.statut, "lance")) });
    if (deja) continue;
    await db.insert(schema.ordresFabrication).values({ tenantId: tenant.id, number: await prochainNumero(tenant.id), productId: l.productId, quantite: l.qte, datePrevue: e.dateEvenement, note, createdBy: user.name });
    n++;
  }
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "traiteur", message: `${n} ordre(s) de fabrication créé(s) pour ${e.number}` });
  redirect(`${BASE}/production?id=${e.id}&ordres=${n}`);
}

/** Crée dans la chaîne de vente négoce le devis ou la commande de l'événement (l'acompte et la facture se font ensuite depuis la commande). */
export async function creerPieceVente(f: FormData) {
  const { user, tenant } = await ctx();
  const e = await evt(tenant.id, String(f.get("id")));
  const type = String(f.get("type")) as TypeDoc;
  if (type !== "devis" && type !== "commande") redirect(`${BASE}/fiche?id=${e.id}`);
  const back = `${BASE}/fiche?id=${e.id}`;
  if (!naturesActives(tenant.settings.company).includes(type)) redirect(`${back}&err=nature`);
  if (!e.clientId) redirect(`${back}&err=client`);
  if ((type === "devis" ? e.devisDocId : e.commandeDocId)) redirect(back);
  const client = await db.query.customers.findFirst({ where: and(eq(schema.customers.id, e.clientId), eq(schema.customers.tenantId, tenant.id)) });
  if (!client) redirect(`${back}&err=client`);
  const rows = await db.select({ l: schema.evenementLignes, p: schema.products }).from(schema.evenementLignes).innerJoin(schema.products, eq(schema.products.id, schema.evenementLignes.productId)).where(eq(schema.evenementLignes.evenementId, e.id));
  if (!rows.length) redirect(`${back}&err=vide`);
  const lines = rows.map(({ l, p }) => ({ productId: p.id, name: p.name, sku: p.sku, qty: l.qte, priceCents: Math.round(l.prixCents / (1 + p.vatRate / 10000)), vatRate: p.vatRate, remisePct: 0 }));
  const d = await creerDoc({ tenantId: tenant.id, user, type, customerId: client.id, customerName: client.name, lines, stock: false, note: `Événement ${e.number} · ${e.nom} le ${e.dateEvenement.split("-").reverse().join("/")}` });
  await db.update(schema.evenementsTraiteur).set(type === "devis" ? { devisDocId: d.id } : { commandeDocId: d.id, statut: "confirme" }).where(eq(schema.evenementsTraiteur.id, e.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "traiteur", message: `${refDoc(type, d.number)} créé depuis l'événement ${e.number}` });
  redirect(`${back}&piece=${type}`);
}
