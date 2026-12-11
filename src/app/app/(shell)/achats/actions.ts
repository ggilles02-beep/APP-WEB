"use server";

import { apercuAchat } from "@/lib/apercu";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { parseEuros } from "@/lib/money";
import { propositionsParFournisseur, ref, tarifsDe } from "@/lib/achats";
import { enregistrerReception } from "@/lib/reception";
import type { OrderLine } from "@/db/schema";
import { TYPES_FF, refPieceFf } from "@/lib/factures-fournisseurs";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

async function ecriture(back: string) {
  const ctx = await requireUser();
  if (!ctx.ecrire) redirect(`${back}?lecture=1`);
  return ctx;
}

async function nouvelleCommande(tenantId: string, userName: string, supplier: string, lines: OrderLine[], note: string) {
  const [r] = await db.select({ n: sql<number>`coalesce(max(${schema.purchaseOrders.number}), 0)::int` }).from(schema.purchaseOrders).where(eq(schema.purchaseOrders.tenantId, tenantId));
  const number = (r?.n ?? 0) + 1;
  const [o] = await db.insert(schema.purchaseOrders).values({ tenantId, number, supplier, lines, note, createdBy: userName }).returning();
  return o;
}

/** Duplication : une commande ou une réception devient une nouvelle commande brouillon (mêmes articles, mêmes prix). */
export async function dupliquerPiece(f: FormData) {
  const { user, tenant } = await ecriture("/app/achats/duplication");
  const id = str(f, "id");
  const type = str(f, "type");
  const T = tenant.id;
  const retour = (msg: string) => `/app/achats/duplication?ok=${encodeURIComponent(msg)}`;
  const garder = async <L extends { productId: string }>(lines: L[]) => {
    const ids = [...new Set(lines.map((l) => l.productId).filter(Boolean))];
    const exist = ids.length ? await db.query.products.findMany({ where: and(eq(schema.products.tenantId, T), inArray(schema.products.id, ids)), columns: { id: true } }) : [];
    const ok = new Set(exist.map((p) => p.id));
    return lines.filter((l) => ok.has(l.productId));
  };
  // Toutes les pièces d'achat se dupliquent (GYL 11 déc.) ; la copie est enregistrée tout de suite puis son aperçu s'ouvre.
  if (type === "annonce") {
    const a = await db.query.annonces.findFirst({ where: and(eq(schema.annonces.id, id), eq(schema.annonces.tenantId, T)) });
    if (!a) redirect("/app/achats/duplication");
    const [r] = await db.select({ n: sql<number>`coalesce(max(${schema.annonces.number}), 0)::int` }).from(schema.annonces).where(eq(schema.annonces.tenantId, T));
    const number = (r?.n ?? 0) + 1;
    const src = `AL${String(a.number).padStart(5, "0")}`;
    const [n] = await db.insert(schema.annonces).values({
      tenantId: T, number, orderId: null, supplier: a.supplier, reference: null, expectedDate: null, note: `Copie de ${src}`, createdBy: user.name, infos: a.infos, pied: a.pied,
      lines: (await garder(a.lines)).map((l) => ({ ...l, recu: 0 })),
    }).returning();
    const nv = `AL${String(number).padStart(5, "0")}`;
    await logEvent({ tenantId: T, userId: user.id, userName: user.name, type: "parametres", message: `Annonce de livraison ${nv} créée par duplication de ${src}` });
    revalidatePath("/app/achats", "layout");
    redirect(apercuAchat("annonce", n.id, retour(`Copie enregistrée : annonce ${nv} (${src}).`)));
  }
  if (type === "facture" || type === "avoir" || type === "avoir_stock") {
    const x = await db.query.facturesFournisseurs.findFirst({ where: and(eq(schema.facturesFournisseurs.id, id), eq(schema.facturesFournisseurs.tenantId, T)) });
    if (!x) redirect("/app/achats/duplication");
    const src = refPieceFf(x.type, x.number);
    // Un avoir sur stock sort la marchandise du stock à l'enregistrement : la copie s'ouvre en saisie, enregistrée à la validation.
    if (x.type === "avoir_stock") redirect(`/app/achats/saisie?type=avoir_stock&depuis=${x.id}`);
    const [c] = await db.select({ n: sql<number>`coalesce(max(${schema.facturesFournisseurs.number}), 0)::int` }).from(schema.facturesFournisseurs)
      .where(and(eq(schema.facturesFournisseurs.tenantId, T), eq(schema.facturesFournisseurs.type, x.type)));
    const number = (c?.n ?? 0) + 1;
    const lines = (await garder(x.lines)).map((l) => ({ ...l, receptionId: "" }));
    const auj = new Date().toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" });
    const ech = new Date(Date.now() + 30 * 86400000).toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" });
    const [n] = await db.insert(schema.facturesFournisseurs).values({
      tenantId: T, type: x.type, number, supplier: x.supplier, supplierRef: null, date: auj, dueDate: ech, lines,
      totalHtCents: x.totalHtCents, totalTvaCents: x.totalTvaCents, totalTtcCents: x.totalTtcCents, sourceIds: [], note: `Copie de ${src}`, createdBy: user.name, infos: x.infos, pied: x.pied,
    }).returning();
    const nv = refPieceFf(x.type, number);
    await logEvent({ tenantId: T, userId: user.id, userName: user.name, type: "parametres", message: `${TYPES_FF[x.type as "facture"]?.label ?? "Pièce"} ${nv} créé(e) par duplication de ${src}` });
    revalidatePath("/app/achats", "layout");
    redirect(apercuAchat("facture", n.id, retour(`Copie enregistrée : ${nv} (${src}).`)));
  }
  // Commande, ou réception copiée en commande (une réception enregistrée entrerait la marchandise en stock).
  let src: { supplier: string; lines: { productId: string; name: string; qty: number; unitCostCents: number | null }[]; label: string } | undefined;
  if (type === "reception") {
    const r = await db.query.receptions.findFirst({ where: and(eq(schema.receptions.id, id), eq(schema.receptions.tenantId, T)) });
    if (r) src = { supplier: r.supplier, lines: r.lines, label: ref("R", r.number) };
  } else {
    const o = await db.query.purchaseOrders.findFirst({ where: and(eq(schema.purchaseOrders.id, id), eq(schema.purchaseOrders.tenantId, T)) });
    if (o) src = { supplier: o.supplier, lines: o.lines, label: ref("C", o.number) };
  }
  if (!src) redirect("/app/achats/duplication");
  const lines = (await garder(src.lines)).map((l) => ({ productId: l.productId, name: l.name, qty: l.qty, received: 0, unitCostCents: l.unitCostCents }));
  const o = await nouvelleCommande(T, user.name, src.supplier, lines, `Copie de ${src.label}`);
  await logEvent({ tenantId: T, userId: user.id, userName: user.name, type: "parametres", message: `Commande fournisseur ${ref("C", o.number)} créée par duplication de ${src.label}` });
  revalidatePath("/app/achats", "layout");
  redirect(apercuAchat("commande", o.id, retour(`Copie enregistrée : commande ${ref("C", o.number)} (${src.label}).`)));
}

/** Génération : une commande brouillon par fournisseur coché, à partir des propositions de réassort. */
export async function genererCommandes(f: FormData) {
  const { user, tenant } = await ecriture("/app/achats/generation");
  const choisis = new Set(f.getAll("fournisseur").map(String));
  if (!choisis.size) redirect("/app/achats/generation?err=vide");
  const groupes = await propositionsParFournisseur(tenant);
  const faites: string[] = [];
  for (const g of groupes) {
    if (!choisis.has(g.fournisseur)) continue;
    const lines = g.lignes.map((l) => ({ productId: l.productId, name: l.name, qty: l.qty, received: 0, unitCostCents: l.costCents }));
    if (!lines.length) continue;
    const o = await nouvelleCommande(tenant.id, user.name, g.fournisseur, lines, "Générée depuis les propositions de réassort");
    faites.push(ref("C", o.number));
  }
  if (faites.length) await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Génération de ${faites.length} commande(s) fournisseur : ${faites.join(", ")}` });
  revalidatePath("/app/achats", "layout");
  revalidatePath("/app/stock", "layout");
  redirect(`/app/achats/consultation?type=commande&statut=brouillon&ok=${encodeURIComponent(`${faites.length} commande(s) générée(s) : ${faites.join(", ")}`)}`);
}

/** Traitements par lot sur les commandes cochées. */
export async function traiterCommandes(f: FormData) {
  const { user, tenant } = await ecriture("/app/achats/traitements");
  const ids = f.getAll("id").map(String).filter(Boolean);
  const action = str(f, "action");
  if (!ids.length) redirect("/app/achats/traitements?err=vide");
  const orders = await db.query.purchaseOrders.findMany({ where: and(eq(schema.purchaseOrders.tenantId, tenant.id), inArray(schema.purchaseOrders.id, ids)) });
  let n = 0;
  for (const o of orders) {
    if (action === "envoyer" && o.status === "brouillon" && o.lines.length) {
      await db.update(schema.purchaseOrders).set({ status: "envoyee", updatedAt: new Date() }).where(eq(schema.purchaseOrders.id, o.id));
      n++;
    } else if (action === "annuler" && (o.status === "brouillon" || o.status === "envoyee")) {
      await db.update(schema.purchaseOrders).set({ status: "annulee", updatedAt: new Date() }).where(eq(schema.purchaseOrders.id, o.id));
      n++;
    } else if (action === "solder" && o.status === "partielle") {
      // Le reliquat n'est plus attendu : il sort des quantités « en commande ».
      await db.update(schema.purchaseOrders).set({ status: "soldee", updatedAt: new Date() }).where(eq(schema.purchaseOrders.id, o.id));
      n++;
    } else if (action === "recevoir" && ["brouillon", "envoyee", "partielle"].includes(o.status)) {
      const lines = o.lines.map((l) => ({ productId: l.productId, name: l.name, qty: Math.round((l.qty - l.received) * 1000) / 1000, unitCostCents: l.unitCostCents })).filter((l) => l.qty > 0);
      if (!lines.length) continue;
      await enregistrerReception({ tenantId: tenant.id, user, order: o, supplier: o.supplier, deliveryNote: null, lines, majPrixAchat: f.get("majPrixAchat") === "on" });
      n++;
    }
  }
  const libelles: Record<string, string> = { envoyer: "marquée(s) envoyée(s)", annuler: "annulée(s)", solder: "soldée(s)", recevoir: "réceptionnée(s) en totalité" };
  if (n) await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Traitement des achats : ${n} commande(s) ${libelles[action] ?? action}` });
  revalidatePath("/app/achats", "layout");
  revalidatePath("/app/stock", "layout");
  redirect(`/app/achats/traitements?ok=${encodeURIComponent(`${n} commande(s) ${libelles[action] ?? "traitée(s)"}`)}`);
}

/** Tarifs d'achat d'un fournisseur : référence et prix d'achat par article. */
export async function enregistrerTarifs(f: FormData) {
  const { user, tenant } = await ecriture("/app/achats/tarifs");
  const fournisseur = str(f, "fournisseur").slice(0, 80);
  if (!fournisseur) redirect("/app/achats/tarifs?err=fournisseur");
  const ids = f.getAll("pid").map(String);
  const majFiche = f.get("majFiche") === "on";
  const prods = ids.length ? await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenant.id), inArray(schema.products.id, ids)) }) : [];
  let n = 0;
  for (const p of prods) {
    const rawPa = str(f, `pa_${p.id}`);
    const refF = str(f, `ref_${p.id}`).slice(0, 40);
    const tarifs = { ...tarifsDe(p.profile) };
    const avant = JSON.stringify(tarifs[fournisseur] ?? null);
    if (!rawPa && !refF) delete tarifs[fournisseur];
    else tarifs[fournisseur] = { ref: refF || undefined, paCents: rawPa ? parseEuros(rawPa) : null };
    const change = JSON.stringify(tarifs[fournisseur] ?? null) !== avant;
    const set: Partial<typeof schema.products.$inferInsert> = {};
    if (change) set.profile = { ...p.profile, tarifsAchat: JSON.stringify(tarifs) };
    // Fournisseur principal de l'article : son tarif devient le prix d'achat de la fiche.
    if (majFiche && rawPa && p.profile.fournisseur === fournisseur && parseEuros(rawPa) !== p.costCents) set.costCents = parseEuros(rawPa);
    if (Object.keys(set).length) {
      await db.update(schema.products).set(set).where(eq(schema.products.id, p.id));
      n++;
    }
  }
  if (n) await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "article", message: `Tarifs d'achat ${fournisseur} : ${n} article(s) mis à jour` });
  revalidatePath("/app/achats", "layout");
  redirect(`/app/achats/tarifs?fournisseur=${encodeURIComponent(fournisseur)}&ok=${n}`);
}
