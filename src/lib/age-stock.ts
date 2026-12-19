import type { TenantSettings } from "./metiers";
import "server-only";
import { and, eq, gt, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { valorisationArticles } from "@/lib/valorisation";

/** Tranches d'âge (en jours) de l'analyse de l'âge du stock. */
export const TRANCHES_AGE = [
  { cle: "t30", label: "0-30 j", max: 30 },
  { cle: "t90", label: "31-90 j", max: 90 },
  { cle: "t180", label: "91-180 j", max: 180 },
  { cle: "t365", label: "181-365 j", max: 365 },
  { cle: "plus", label: "+ 1 an", max: Infinity },
] as const;
export type CleTranche = (typeof TRANCHES_AGE)[number]["cle"] | "inconnu";
export const trancheDe = (jours: number): CleTranche => TRANCHES_AGE.find((t) => jours <= t.max)!.cle;

/**
 * Âge du stock, premier entré premier sorti : le stock restant d'un article est attribué à ses entrées les plus récentes
 * (réceptions, entrées exceptionnelles, ajustements et inventaires positifs). La part que les entrées ne couvrent pas est
 * « date inconnue ». Valeur au prix de revient (sinon PA de la fiche).
 */
export async function ageStock(tenantId: string, maintenant = new Date(), opts: { etab?: string[]; settings?: TenantSettings } = {}) {
  const articles = (await valorisationArticles(tenantId, opts)).filter((a) => a.qty > 0);
  const entrees = articles.length
    ? await db
        .select({ productId: schema.stockMovements.productId, q: schema.stockMovements.quantity, le: schema.stockMovements.createdAt })
        .from(schema.stockMovements)
        .where(and(eq(schema.stockMovements.tenantId, tenantId), gt(schema.stockMovements.quantity, 0), inArray(schema.stockMovements.type, ["entree", "ajustement", "inventaire"])))
    : [];
  const parArticle = new Map<string, { q: number; le: Date }[]>();
  for (const e of entrees) (parArticle.get(e.productId) ?? parArticle.set(e.productId, []).get(e.productId)!).push({ q: e.q, le: e.le });
  const jour = 86400000;
  return articles.map((a) => {
    const lots = (parArticle.get(a.id) ?? []).sort((x, y) => y.le.getTime() - x.le.getTime());
    const unit = a.unit.pr ?? a.fiche ?? 0;
    const parTranche: Partial<Record<CleTranche, number>> = {};
    let reste = a.qty, sommeAge = 0, qteDatee = 0, plusAncien: Date | null = null;
    for (const l of lots) {
      if (reste <= 0) break;
      const q = Math.min(reste, l.q);
      const j = Math.max(0, Math.floor((maintenant.getTime() - l.le.getTime()) / jour));
      const t = trancheDe(j);
      parTranche[t] = (parTranche[t] ?? 0) + q;
      sommeAge += q * j; qteDatee += q; reste -= q; plusAncien = l.le;
    }
    if (reste > 0) parTranche.inconnu = reste;
    return {
      ...a, unitValo: unit, parTranche,
      ageMoyen: qteDatee ? Math.round(sommeAge / qteDatee) : null,
      derniereEntree: lots[0]?.le ?? null, plusAncien,
    };
  });
}
