import { FUSEAU } from "@/lib/fuseau";
import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { RetourLigne } from "@/db/schema";
import { addMovement } from "@/lib/stock";
import { logEvent } from "@/lib/events";
import { numeroDeCode } from "@/lib/barcode";

const arrondi = (x: number) => Math.round(x * 1000) / 1000;

/** Ticket retrouvé par son numéro (ou son code-barres) avec, par ligne, ce qui a déjà été rendu. */
export async function ticketRetournable(tenantId: string, saisie: string) {
  const numero = numeroDeCode(saisie);
  if (numero === null) return { erreur: "Numéro de ticket invalide." } as const;
  const sale = await db.query.sales.findFirst({ where: and(eq(schema.sales.tenantId, tenantId), eq(schema.sales.number, numero)) });
  if (!sale) return { erreur: `Ticket N° ${numero} introuvable.` } as const;
  if (sale.cancelsSaleId) return { erreur: "Ce ticket est un ticket d'annulation." } as const;
  const annule = await db.query.sales.findFirst({ where: and(eq(schema.sales.tenantId, tenantId), eq(schema.sales.cancelsSaleId, sale.id)) });
  if (annule) return { erreur: `Ce ticket a été annulé (ticket N° ${annule.number}).` } as const;
  const lignes = await db.query.saleLines.findMany({ where: eq(schema.saleLines.saleId, sale.id) });
  const deja = await db.query.retoursClients.findMany({ where: and(eq(schema.retoursClients.tenantId, tenantId), eq(schema.retoursClients.saleId, sale.id)) });
  const rendu = new Map<string, number>();
  for (const r of deja) for (const l of r.lines) rendu.set(l.saleLineId, arrondi((rendu.get(l.saleLineId) ?? 0) + l.qty));
  return {
    sale,
    lignes: lignes.filter((l) => l.quantity > 0).map((l) => ({ id: l.id, productId: l.productId, label: l.label, vendu: l.quantity, rendu: rendu.get(l.id) ?? 0, reste: arrondi(l.quantity - (rendu.get(l.id) ?? 0)), unitCents: Math.round(l.totalCents / l.quantity) })),
  } as const;
}

const jourParis = (d: Date) => d.toLocaleDateString("fr-CA", { timeZone: FUSEAU });
const plusJours = (d: string, n: number) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

/** Retour client : remise en stock, trace, et bon d'avoir (numéro, solde, validité un an). Aucun mouvement d'espèces : le remboursement se fait par bon. */
export async function enregistrerRetour(p: {
  tenantId: string; user: { id: string; name: string }; mode: "controle" | "libre"; delaiJours: number; saleSaisie?: string; motif: string;
  remboursement?: "bon" | "especes"; caisseCode?: string; // espèces : sortie du tiroir de la journée ouverte de cette caisse
  lignes: { id: string; qty: number }[]; // controle : id de ligne de ticket ; libre : id d'article
}) {
  const motif = p.motif.trim().slice(0, 200);
  const retour: RetourLigne[] = [];
  let sale: typeof schema.sales.$inferSelect | null = null;
  if (p.mode === "controle") {
    const t = await ticketRetournable(p.tenantId, p.saleSaisie ?? "");
    if ("erreur" in t) throw new Error(t.erreur);
    sale = t.sale;
    if (p.delaiJours > 0 && jourParis(new Date()) > plusJours(jourParis(sale.createdAt), p.delaiJours)) throw new Error(`Délai de retour dépassé (${p.delaiJours} jours après la vente).`);
    for (const l of p.lignes) {
      const src = t.lignes.find((x) => x.id === l.id);
      if (!src || !(l.qty > 0)) continue;
      if (l.qty > src.reste + 1e-9) throw new Error(`« ${src.label} » : ${src.reste} restant à rendre (${src.rendu} déjà rendu).`);
      retour.push({ saleLineId: src.id, productId: src.productId, label: src.label, qty: arrondi(l.qty), unitCents: src.unitCents });
    }
  } else {
    const prods = await db.query.products.findMany({ where: and(eq(schema.products.tenantId, p.tenantId), inArray(schema.products.id, p.lignes.map((l) => l.id).filter(Boolean))), columns: { id: true, name: true, priceCents: true } });
    for (const l of p.lignes) {
      const pr = prods.find((x) => x.id === l.id);
      if (pr && l.qty > 0) retour.push({ saleLineId: "", productId: pr.id, label: pr.name, qty: arrondi(l.qty), unitCents: pr.priceCents });
    }
  }
  if (!retour.length) throw new Error("Indique au moins un article et une quantité à rendre.");
  const total = retour.reduce((s, l) => s + Math.round(l.qty * l.unitCents), 0);
  const especes = p.remboursement === "especes";
  let jour: typeof schema.days.$inferSelect | undefined;
  if (especes) {
    if (!p.caisseCode) throw new Error("Caisse inconnue : le remboursement en espèces demande une caisse.");
    jour = await db.query.days.findFirst({ where: and(eq(schema.days.tenantId, p.tenantId), eq(schema.days.caisseCode, p.caisseCode), eq(schema.days.status, "open")) });
    if (!jour) throw new Error("La journée n'est pas ouverte sur cette caisse : ouvre-la avant de rembourser en espèces.");
  }
  return db.transaction(async (tx) => {
    const [r] = await tx.select({ n: sql<number>`coalesce(max(${schema.retoursClients.number}), 0)::int` }).from(schema.retoursClients).where(eq(schema.retoursClients.tenantId, p.tenantId));
    const number = (r?.n ?? 0) + 1;
    const code = `AV${String(number).padStart(6, "0")}${Math.floor(100 + Math.random() * 900)}`;
    const expire = plusJours(jourParis(new Date()), 365);
    if (!especes) await tx.insert(schema.bons).values({ tenantId: p.tenantId, code, kind: "avoir", initialCents: total, balanceCents: total, expires: expire, origine: `Retour RC${String(number).padStart(5, "0")}${sale ? ` (ticket N° ${sale.number})` : " (sans contrôle)"}`, createdBy: p.user.name });
    await tx.insert(schema.retoursClients).values({ tenantId: p.tenantId, number, saleId: sale?.id ?? null, saleNumber: sale?.number ?? null, mode: p.mode, lines: retour, totalCents: total, bonCode: especes ? null : code, remboursement: especes ? "especes" : "bon", motif, userName: p.user.name });
    if (especes && jour) await tx.insert(schema.operationsCaisse).values({ tenantId: p.tenantId, dayId: jour.id, caisseCode: jour.caisseCode, operation: "RR", label: "Remboursement de retour", sens: "sortie", mode: "especes", reglement: "especes", amountCents: total, commentaire: `Retour RC${String(number).padStart(5, "0")}${sale ? ` · ticket N° ${sale.number}` : " · sans contrôle"}`, userName: p.user.name });
    const depot = typeof sale?.extra?.depot === "string" ? sale.extra.depot : undefined;
    for (const l of retour) if (l.productId) await addMovement({ tenantId: p.tenantId, userId: p.user.id, productId: l.productId, type: "entree", quantity: l.qty, note: `Retour client RC${String(number).padStart(5, "0")}${sale ? ` — ticket N° ${sale.number}` : " — sans contrôle"}`, motif: "Retour client", depot }, tx);
    return { number, code: especes ? "" : code, especes, total, expire, ref: `RC${String(number).padStart(5, "0")}` };
  }).then(async (res) => {
    await logEvent({ tenantId: p.tenantId, userId: p.user.id, userName: p.user.name, type: "retour", message: `Retour client ${res.ref}${sale ? ` (ticket N° ${sale.number})` : " sans contrôle du ticket"} : ${retour.length} ligne(s), ${especes ? `remboursé en espèces ${(total / 100).toFixed(2).replace(".", ",")} €` : `bon ${res.code}`}` });
    return res;
  });
}

/** Règlement par bon d'avoir : le code doit exister, ne pas être périmé et avoir assez de solde ; le solde est débité dans la même transaction que la vente. */
export async function debiterBon(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], tenantId: string, code: string, cents: number) {
  const c = code.trim().toUpperCase();
  if (!c) throw new Error("Indique le numéro du bon d'avoir.");
  const [b] = await tx.select().from(schema.bons).where(and(eq(schema.bons.tenantId, tenantId), eq(schema.bons.code, c))).for("update");
  if (!b) throw new Error(`Bon d'avoir ${c} introuvable.`);
  if (b.expires && b.expires < jourParis(new Date())) throw new Error(`Bon d'avoir ${c} périmé depuis le ${b.expires.split("-").reverse().join("/")}.`);
  if (b.balanceCents < cents) throw new Error(`Bon d'avoir ${c} : solde ${(b.balanceCents / 100).toFixed(2).replace(".", ",")} € insuffisant.`);
  await tx.update(schema.bons).set({ balanceCents: b.balanceCents - cents }).where(eq(schema.bons.id, b.id));
  return c;
}

export async function listerRetours(tenantId: string, limite = 50) {
  return db.query.retoursClients.findMany({ where: eq(schema.retoursClients.tenantId, tenantId), orderBy: desc(schema.retoursClients.number), limit: limite });
}
