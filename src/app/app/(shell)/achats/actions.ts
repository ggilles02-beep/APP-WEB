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
  let src: { supplier: string; lines: { productId: string; name: string; qty: number; unitCostCents: number | null }[]; label: string } | undefined;
  if (type === "reception") {
    const r = await db.query.receptions.findFirst({ where: and(eq(schema.receptions.id, id), eq(schema.receptions.tenantId, tenant.id)) });
    if (r) src = { supplier: r.supplier, lines: r.lines, label: ref("R", r.number) };
  } else {
    const o = await db.query.purchaseOrders.findFirst({ where: and(eq(schema.purchaseOrders.id, id), eq(schema.purchaseOrders.tenantId, tenant.id)) });
    if (o) src = { supplier: o.supplier, lines: o.lines, label: ref("C", o.number) };
  }
  if (!src) redirect("/app/achats/duplication");
  // Les articles supprimés depuis sont écartés.
  const ids = src.lines.map((l) => l.productId);
  const exist = ids.length ? await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenant.id), inArray(schema.products.id, ids)), columns: { id: true } }) : [];
  const ok = new Set(exist.map((p) => p.id));
  const lines = src.lines.filter((l) => ok.has(l.productId)).map((l) => ({ productId: l.productId, name: l.name, qty: l.qty, received: 0, unitCostCents: l.unitCostCents }));
  const o = await nouvelleCommande(tenant.id, user.name, src.supplier, lines, `Copie de ${src.label}`);
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Commande fournisseur ${ref("C", o.number)} créée par duplication de ${src.label}` });
  revalidatePath("/app/achats", "layout");
  // Copie enregistrée tout de suite (GYL 11 déc.) : son aperçu PDF s'ouvre, puis retour à la liste des duplications.
  redirect(apercuAchat("commande", o.id, `/app/achats/duplication?ok=${encodeURIComponent(`Copie enregistrée : commande ${ref("C", o.number)} (${src.label}).`)}`));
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
