import { finDuJour } from "@/lib/fuseau";
import type { TenantSettings } from "./metiers";
import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { stockList } from "@/lib/stock";
import { fournisseurDe } from "@/lib/achats";
import { prixADate } from "@/lib/prix-historique";

/** Méthodes de valorisation du stock demandées par GYL (10 déc.). */
export const METHODES_VALO = {
  pr: "Prix de revient",
  pa: "Prix d'achat",
  dernierPr: "Dernier prix de revient",
  dernierPa: "Dernier prix d'achat",
  prmp: "Prix de revient moyen pondéré",
  dernierPrmp: "Dernier prix de revient pondéré",
  pamp: "Prix d'achat moyen pondéré",
  ht: "Prix de vente HT",
} as const;
/** Libellés courts pour les en-têtes serrés. */
export const METHODES_COURTES = { pr: "PR", pa: "PA", dernierPr: "Dernier PR", dernierPa: "Dernier PA", prmp: "PR moyen pondéré", dernierPrmp: "Dernier PR pondéré", pamp: "PA moyen pondéré", ht: "PV HT" } as const;
export type MethodeValo = keyof typeof METHODES_VALO;
export const estMethodeValo = (m: unknown): m is MethodeValo => typeof m === "string" && m in METHODES_VALO;

const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null);

/**
 * Prix unitaire de chaque article suivi en stock pour chaque méthode. Sources : fiche article (PA, revient de base, dernier revient),
 * réceptions (dernier PA, moyennes pondérées par les quantités reçues ; revient calculé par réception). Sans valeur, la méthode
 * reprend le prix d'achat de la fiche (signalé « repli »).
 */
export async function valorisationArticles(tenantId: string, opts: { date?: string; etab?: string[]; settings?: TenantSettings } = {}) {
  const [rows, recs0, hist] = await Promise.all([
    stockList(tenantId, opts),
    db.query.receptions.findMany({ where: eq(schema.receptions.tenantId, tenantId), columns: { createdAt: true, lines: true, revient: true } }),
    opts.date ? prixADate(tenantId, opts.date) : Promise.resolve(null),
  ]);
  // À une date passée : seules les réceptions et calculs de revient déjà faits ce jour-là comptent.
  const fin = opts.date ? finDuJour(opts.date) : null;
  const recs = fin ? recs0.filter((r) => r.createdAt <= fin).map((r) => ({ ...r, revient: r.revient && r.revient.date <= opts.date! ? r.revient : null })) : recs0;
  recs.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const pa = new Map<string, { q: number; v: number; dernier: number }>();
  const pr = new Map<string, { q: number; v: number }>();
  // Dernier revient pondéré : moyenne pondérée des lignes de la dernière réception qui porte l'article.
  const prDernier = new Map<string, number>();
  for (const r of recs) {
    for (const l of Array.isArray(r.lines) ? r.lines : []) {
      if (l.unitCostCents == null || !(l.qty > 0)) continue;
      const x = pa.get(l.productId) ?? { q: 0, v: 0, dernier: 0 };
      x.q += l.qty; x.v += l.qty * l.unitCostCents; x.dernier = l.unitCostCents;
      pa.set(l.productId, x);
    }
    const cetteRec = new Map<string, { q: number; v: number }>();
    for (const l of r.revient?.lignes ?? []) {
      if (!(l.qty > 0)) continue;
      const y = cetteRec.get(l.productId) ?? { q: 0, v: 0 }; y.q += l.qty; y.v += l.qty * l.revientUnitCents; cetteRec.set(l.productId, y);
      const x = pr.get(l.productId) ?? { q: 0, v: 0 };
      x.q += l.qty; x.v += l.qty * l.revientUnitCents;
      pr.set(l.productId, x);
    }
    for (const [id, y] of cetteRec) prDernier.set(id, Math.round(y.v / y.q));
  }
  return rows.map((r) => {
    const p = r.profile as Record<string, unknown>;
    const fiche = r.cost ?? null;
    const prBase = n(p.revientCents) ?? n(p.dernierRevientCents) ?? null;
    const a = pa.get(r.id), b = pr.get(r.id);
    const h = hist?.get(r.id);
    const unit: Record<MethodeValo, number | null> = hist ? {
      // Prix tels qu'ils étaient à la date : historique daté (fiche et stock), puis réceptions déjà faites ce jour-là.
      pa: h?.paFiche ?? null,
      pr: h?.prFiche ?? h?.dernierPr ?? null,
      dernierPr: h?.dernierPr ?? (prDernier.get(r.id) ?? null),
      dernierPa: h?.dernierPa ?? (a ? a.dernier : null),
      prmp: b && b.q ? Math.round(b.v / b.q) : null,
      dernierPrmp: prDernier.get(r.id) ?? null,
      pamp: h?.pmpPa ?? (a && a.q ? Math.round(a.v / a.q) : null),
      ht: Math.round(r.price / (1 + r.vatRate / 10000)),
    } : {
      pa: fiche,
      pr: prBase,
      dernierPr: n(p.dernierRevientCents),
      dernierPa: a ? a.dernier : null,
      prmp: b && b.q ? Math.round(b.v / b.q) : null,
      dernierPrmp: prDernier.get(r.id) ?? null,
      pamp: a && a.q ? Math.round(a.v / a.q) : null,
      ht: Math.round(r.price / (1 + r.vatRate / 10000)),
    };
    return {
      id: r.id, name: r.name, sku: r.sku, qty: Math.max(0, r.stock ?? 0), category: r.category ?? "Sans catégorie",
      famille: typeof p.famille === "string" && p.famille ? p.famille : "Sans famille",
      rayon: typeof p.rayon === "string" && p.rayon ? p.rayon : "Sans rayon",
      fournisseur: fournisseurDe(p) || "Sans fournisseur",
      fiche: h ? h.paFiche : fiche, unit, reconstitue: h?.reconstitue ?? false,
    };
  });
}
