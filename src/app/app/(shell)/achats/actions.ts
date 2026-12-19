"use server";
import { FUSEAU } from "@/lib/fuseau";

import { FUSEAU } from "@/lib/fuseau";
import { delaisFournisseurs } from "@/lib/delai-fournisseur";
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
import { estNatureAchat, sourceAchat } from "@/lib/achats-copie";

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
  // Nature de la copie au choix (GYL 11 déc. : « une commande en réception, une annonce en commande ») ; par défaut la même.
  const c0 = str(f, "cible");
  const cible = estNatureAchat(c0) ? c0 : estNatureAchat(type) ? type : "commande";
  const T = tenant.id;
  const src = await sourceAchat(T, type, id);
  if (!src) redirect("/app/achats/duplication");
  const retour = (msg: string) => `/app/achats/duplication?ok=${encodeURIComponent(msg)}`;
  // Réception et avoir sur stock bougent le stock à l'enregistrement : la copie s'ouvre en saisie, enregistrée à la validation.
  if (cible === "reception") redirect(`/app/achats/saisie?type=reception&copie=${type}:${id}`);
  // Idem pour le retour, l'avoir sur stock et la facture (une facture sans réception fait entrer la marchandise).
  if (cible === "avoir_stock" || cible === "retour" || cible === "facture") redirect(`/app/achats/saisie?type=${cible}&copie=${type}:${id}`);
  if (cible === "annonce") {
    const [r] = await db.select({ n: sql<number>`coalesce(max(${schema.annonces.number}), 0)::int` }).from(schema.annonces).where(eq(schema.annonces.tenantId, T));
    const number = (r?.n ?? 0) + 1;
    const [n] = await db.insert(schema.annonces).values({
      tenantId: T, number, orderId: null, supplier: src.supplier, reference: null, expectedDate: null, note: `Copie de ${src.label}`, createdBy: user.name,
      infos: src.infos as typeof schema.annonces.$inferInsert.infos, lines: src.lines.map((l) => ({ ...l, recu: 0 })),
    }).returning();
    const nv = `AL${String(number).padStart(5, "0")}`;
    await logEvent({ tenantId: T, userId: user.id, userName: user.name, type: "parametres", message: `Annonce de livraison ${nv} créée par duplication de ${src.label}` });
    revalidatePath("/app/achats", "layout");
    redirect(apercuAchat("annonce", n.id, retour(`Copie enregistrée : annonce ${nv} (${src.label}).`)));
  }
  if (cible === "avoir") {
    const [c] = await db.select({ n: sql<number>`coalesce(max(${schema.facturesFournisseurs.number}), 0)::int` }).from(schema.facturesFournisseurs)
      .where(and(eq(schema.facturesFournisseurs.tenantId, T), eq(schema.facturesFournisseurs.type, cible)));
    const number = (c?.n ?? 0) + 1;
    const prods = src.lines.length ? await db.query.products.findMany({ where: and(eq(schema.products.tenantId, T), inArray(schema.products.id, src.lines.map((l) => l.productId))), columns: { id: true, vatRate: true } }) : [];
    const tva = new Map(prods.map((p) => [p.id, p.vatRate]));
    const lines = src.lines.map((l) => ({ productId: l.productId, name: l.name, qty: l.qty, unitCostCents: l.unitCostCents ?? 0, vatRate: tva.get(l.productId) ?? 2000, receptionId: "", ...(l.ecoCents ? { ecoCents: l.ecoCents } : {}) }));
    const ht = lines.reduce((s, l) => s + Math.round(l.qty * l.unitCostCents) + Math.round(l.qty * (l.ecoCents ?? 0)), 0);
    const tv = lines.reduce((s, l) => s + Math.round((Math.round(l.qty * l.unitCostCents) * l.vatRate) / 10000), 0);
    const jour = (n: number) => new Date(Date.now() + n * 86400000).toLocaleDateString("fr-CA", { timeZone: FUSEAU });
    const [n] = await db.insert(schema.facturesFournisseurs).values({
      tenantId: T, type: cible, number, supplier: src.supplier, supplierRef: null, date: jour(0), dueDate: jour((await delaisFournisseurs(T, tenant.settings)).de(src.supplier)), lines,
      totalHtCents: ht, totalTvaCents: tv, totalTtcCents: ht + tv, sourceIds: [], note: `Copie de ${src.label}`, createdBy: user.name, infos: src.infos as typeof schema.facturesFournisseurs.$inferInsert.infos,
    }).returning();
    const nv = refPieceFf(cible, number);
    await logEvent({ tenantId: T, userId: user.id, userName: user.name, type: "parametres", message: `${TYPES_FF[cible].label} ${nv} créé(e) par duplication de ${src.label}` });
    revalidatePath("/app/achats", "layout");
    redirect(apercuAchat("facture", n.id, retour(`Copie enregistrée : ${nv} (${src.label}).`)));
  }
  const o = await nouvelleCommande(T, user.name, src.supplier, src.lines.map((l) => ({ productId: l.productId, name: l.name, qty: l.qty, received: 0, unitCostCents: l.unitCostCents })), `Copie de ${src.label}`);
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

/** Génération d'une seule commande, depuis le bouton « Générer » de l'en-tête d'un fournisseur (GYL 15 déc.). */
export async function genererCommandeFournisseur(un: string, f: FormData) {
  const { user, tenant } = await ecriture("/app/achats/generation");
  const bloc = str(f, "bloc");
  const retour = (q: string) => `/app/achats/generation?${bloc ? `bloc=${encodeURIComponent(bloc)}&` : ""}${q}`;
  const g = (await propositionsParFournisseur(tenant)).find((x) => x.fournisseur === un);
  if (!g || !g.lignes.length) redirect(retour("err=vide"));
  const lines = g.lignes.map((l) => ({ productId: l.productId, name: l.name, qty: l.qty, received: 0, unitCostCents: l.costCents }));
  const o = await nouvelleCommande(tenant.id, user.name, g.fournisseur, lines, "Générée depuis les propositions de réassort");
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Génération de la commande fournisseur ${ref("C", o.number)} (${g.fournisseur})` });
  revalidatePath("/app/achats", "layout");
  revalidatePath("/app/stock", "layout");
  redirect(retour(`ok=${encodeURIComponent(`Commande ${ref("C", o.number)} générée pour ${g.fournisseur}`)}`));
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
