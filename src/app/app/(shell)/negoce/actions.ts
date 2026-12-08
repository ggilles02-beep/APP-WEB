"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { MODES_REGLEMENT, TYPES, estType, modifiable, refDoc, totaux, type TypeDoc } from "@/lib/negoce";
import { creerDoc, lireLignes, type Doc } from "@/lib/negoce-serveur";
import type { NegoceLine } from "@/db/schema";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const date = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");
const arrondi = (x: number) => Math.round(x * 1000) / 1000;

async function ecriture(back: string) {
  const ctx = await requireUser();
  if (!ctx.ecrire) redirect(`${back}${back.includes("?") ? "&" : "?"}lecture=1`);
  return ctx;
}
const journal = (tenantId: string, user: { id: string; name: string }, message: string) => logEvent({ tenantId, userId: user.id, userName: user.name, type: "parametres", message });
const fini = (to: string) => { revalidatePath("/app/negoce", "layout"); revalidatePath("/app/stock", "layout"); redirect(to); };

async function docs(tenantId: string, ids: string[]) {
  if (!ids.length) return [];
  return db.query.salesDocs.findMany({ where: and(eq(schema.salesDocs.tenantId, tenantId), inArray(schema.salesDocs.id, ids)) });
}

/** Saisie ou modification d'une pièce. */
export async function enregistrerDoc(f: FormData) {
  const id = str(f, "id");
  const type = str(f, "type");
  if (!estType(type)) redirect("/app/negoce/saisie");
  const back = `/app/negoce/fiche?${id ? `id=${id}` : `type=${type}`}`;
  const { user, tenant } = await ecriture(back);
  const customerId = str(f, "customerId");
  const client = customerId ? await db.query.customers.findFirst({ where: and(eq(schema.customers.id, customerId), eq(schema.customers.tenantId, tenant.id)) }) : undefined;
  if (!client) redirect(`${back}&err=client`);
  const lines = await lireLignes(f, tenant.id);
  if (!lines.length) redirect(`${back}&err=lignes`);
  const champs = { customerId: client.id, customerName: client.name, customerRef: str(f, "customerRef").slice(0, 60) || null, date: date(str(f, "date")), dueDate: date(str(f, "dueDate")) || null, note: str(f, "note").slice(0, 1000) || null };
  if (id) {
    const [d] = await docs(tenant.id, [id]);
    if (!d) redirect("/app/negoce/consultation");
    if (!modifiable(d)) redirect(`/app/negoce/fiche?id=${id}&err=statut`);
    const t = totaux(lines);
    await db.update(schema.salesDocs).set({ ...champs, date: champs.date || d.date, lines: lines.map((l) => ({ ...l, done: 0 })), totalHtCents: t.ht, totalTvaCents: t.tva, totalTtcCents: t.ttc, updatedAt: new Date() }).where(eq(schema.salesDocs.id, id));
    fini(`/app/negoce/fiche?id=${id}&ok=1`);
  }
  // Livraison d'une commande (quantités modifiables : livraison partielle possible).
  const depuis = str(f, "depuis");
  const [cde] = type === "livraison" && depuis ? await docs(tenant.id, [depuis]) : [];
  if (cde && (cde.type !== "commande" || !["en_cours", "partielle"].includes(cde.status))) redirect(`/app/negoce/fiche?id=${cde.id}&err=statut`);
  // Une livraison ou une facture saisie directement fait sortir le stock.
  const d = await creerDoc({ tenantId: tenant.id, user, type, ...champs, date: champs.date || undefined, lines, sourceIds: cde ? [cde.id] : [], sortieStock: type === "livraison" || type === "facture" });
  if (cde) {
    const livre = new Map<string, number>();
    for (const l of lines) livre.set(l.productId, (livre.get(l.productId) ?? 0) + l.qty);
    const maj = cde.lines.map((l) => { const q = Math.min(l.qty - (l.done ?? 0), livre.get(l.productId) ?? 0); livre.set(l.productId, (livre.get(l.productId) ?? 0) - q); return { ...l, done: arrondi((l.done ?? 0) + Math.max(0, q)) }; });
    const tout = maj.every((l) => (l.done ?? 0) >= l.qty);
    await db.update(schema.salesDocs).set({ lines: maj, status: tout ? "livree" : "partielle", updatedAt: new Date() }).where(eq(schema.salesDocs.id, cde.id));
  }
  await journal(tenant.id, user, `${TYPES[type].label} ${refDoc(type, d.number)} créé(e) pour ${client.name}`);
  fini(`/app/negoce/fiche?id=${d.id}&ok=1`);
}

/** Génération : transforme des pièces en pièces suivantes (devis → commande → livraison → facture). */
export async function generer(f: FormData) {
  const op = str(f, "op");
  const back = str(f, "back") || "/app/negoce/generation";
  const { user, tenant } = await ecriture(back);
  const ids = f.getAll("id").map(String).filter(Boolean);
  const liste = await docs(tenant.id, ids);
  if (!liste.length) redirect(`${back}${back.includes("?") ? "&" : "?"}err=vide`);
  const crees: Doc[] = [];

  if (op === "devis_commande") {
    for (const d of liste.filter((x) => x.type === "devis" && ["brouillon", "envoye", "accepte"].includes(x.status))) {
      crees.push(await creerDoc({ tenantId: tenant.id, user, type: "commande", customerId: d.customerId, customerName: d.customerName, customerRef: d.customerRef, lines: d.lines, sourceIds: [d.id], note: d.note, sortieStock: false }));
      await db.update(schema.salesDocs).set({ status: "transforme", updatedAt: new Date() }).where(eq(schema.salesDocs.id, d.id));
    }
  } else if (op === "commande_livraison") {
    for (const d of liste.filter((x) => x.type === "commande" && (x.status === "en_cours" || x.status === "partielle"))) {
      const reste: NegoceLine[] = d.lines.map((l) => ({ ...l, qty: arrondi(l.qty - (l.done ?? 0)) })).filter((l) => l.qty > 0);
      if (!reste.length) continue;
      crees.push(await creerDoc({ tenantId: tenant.id, user, type: "livraison", customerId: d.customerId, customerName: d.customerName, customerRef: d.customerRef, lines: reste, sourceIds: [d.id], sortieStock: true }));
      await db.update(schema.salesDocs).set({ status: "livree", lines: d.lines.map((l) => ({ ...l, done: l.qty })), updatedAt: new Date() }).where(eq(schema.salesDocs.id, d.id));
    }
  } else if (op === "livraisons_facture") {
    // Une facture par client, regroupant ses bons de livraison cochés.
    const parClient = new Map<string, Doc[]>();
    for (const d of liste.filter((x) => x.type === "livraison" && x.status === "livree")) parClient.set(d.customerId ?? d.customerName, [...(parClient.get(d.customerId ?? d.customerName) ?? []), d]);
    for (const bls of parClient.values()) {
      const lines = bls.flatMap((b) => b.lines.map((l) => ({ ...l, done: 0 })));
      const refs = bls.map((b) => refDoc("livraison", b.number)).join(", ");
      crees.push(await creerDoc({ tenantId: tenant.id, user, type: "facture", customerId: bls[0].customerId, customerName: bls[0].customerName, customerRef: bls[0].customerRef, lines, sourceIds: bls.map((b) => b.id), note: `Livraisons ${refs}`, sortieStock: false }));
      await db.update(schema.salesDocs).set({ status: "facturee", updatedAt: new Date() }).where(inArray(schema.salesDocs.id, bls.map((b) => b.id)));
      // Commandes d'origine entièrement livrées et facturées.
      const cdeIds = [...new Set(bls.flatMap((b) => b.sourceIds))];
      for (const c of await docs(tenant.id, cdeIds)) {
        if (c.type !== "commande" || c.status !== "livree") continue;
        const sesBl = await db.query.salesDocs.findMany({ where: and(eq(schema.salesDocs.tenantId, tenant.id), eq(schema.salesDocs.type, "livraison")) });
        if (sesBl.filter((b) => b.sourceIds.includes(c.id)).every((b) => b.status === "facturee")) await db.update(schema.salesDocs).set({ status: "facturee", updatedAt: new Date() }).where(eq(schema.salesDocs.id, c.id));
      }
    }
  } else if (op === "commande_facture") {
    // Facture directe d'une commande pas encore livrée : la marchandise sort du stock à la facturation.
    for (const d of liste.filter((x) => x.type === "commande" && x.status === "en_cours" && x.lines.every((l) => !l.done))) {
      crees.push(await creerDoc({ tenantId: tenant.id, user, type: "facture", customerId: d.customerId, customerName: d.customerName, customerRef: d.customerRef, lines: d.lines, sourceIds: [d.id], note: `Commande ${refDoc("commande", d.number)}`, sortieStock: true }));
      await db.update(schema.salesDocs).set({ status: "facturee", lines: d.lines.map((l) => ({ ...l, done: l.qty })), updatedAt: new Date() }).where(eq(schema.salesDocs.id, d.id));
    }
  }
  const refs = crees.map((d) => refDoc(d.type, d.number)).join(", ");
  if (crees.length) await journal(tenant.id, user, `Génération (${op}) : ${refs}`);
  if (crees.length === 1) fini(`/app/negoce/fiche?id=${crees[0].id}&ok=1`);
  fini(`/app/negoce/consultation?ok=${encodeURIComponent(crees.length ? `${crees.length} pièce(s) créée(s) : ${refs}` : "Aucune pièce à générer")}`);
}

/** Changements de statut, sur une pièce ou un lot. */
export async function traiter(f: FormData) {
  const action = str(f, "action");
  const back = str(f, "back") || "/app/negoce/traitements";
  const { user, tenant } = await ecriture(back);
  const ids = f.getAll("id").map(String).filter(Boolean);
  const liste = await docs(tenant.id, ids);
  if (!liste.length) redirect(`${back}${back.includes("?") ? "&" : "?"}err=vide`);
  const regles: Record<string, { type: TypeDoc; de: string[]; vers: string }> = {
    envoyer: { type: "devis", de: ["brouillon"], vers: "envoye" },
    accepter: { type: "devis", de: ["brouillon", "envoye"], vers: "accepte" },
    refuser: { type: "devis", de: ["brouillon", "envoye", "accepte"], vers: "refuse" },
    annuler: { type: "commande", de: ["en_cours"], vers: "annulee" },
    solder: { type: "commande", de: ["partielle"], vers: "soldee" },
    regler: { type: "facture", de: ["a_regler"], vers: "reglee" },
  };
  const r = regles[action];
  let n = 0;
  if (r) {
    const mode = str(f, "mode");
    for (const d of liste) {
      if (d.type !== r.type || !r.de.includes(d.status)) continue;
      if (action === "annuler" && d.lines.some((l) => l.done)) continue;
      await db.update(schema.salesDocs).set({ status: r.vers, updatedAt: new Date(), ...(action === "regler" ? { paidAt: new Date(), paymentMethod: MODES_REGLEMENT[mode] ? mode : "virement" } : {}) }).where(eq(schema.salesDocs.id, d.id));
      n++;
    }
  }
  if (n) await journal(tenant.id, user, `Vente négoce : ${n} pièce(s) — ${action}`);
  fini(`${back}${back.includes("?") ? "&" : "?"}ok=${encodeURIComponent(`${n} pièce(s) traitée(s)`)}`);
}
