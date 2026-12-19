// Critère « dimensions » commun : recherche articles, stock disponible, inventaire, commandes et réceptions.
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { TenantSettings } from "@/lib/metiers";
import { dimensionsFor, grillesFor, masquesFor } from "@/lib/societe";
import { lireAxes } from "@/lib/declinaisons";

import type { DimInfo, DimOpts } from "@/lib/dimcrit";
export * from "@/lib/dimcrit";

/** Valeurs proposées : masques et valeurs de chaque dimension (grilles actives). */
export function dimOptions(s: TenantSettings, metier: string): DimOpts {
  const d = dimensionsFor(s, metier);
  const grilles = grillesFor(s, metier);
  const vals: Record<number, string[]> = {};
  for (const g of grilles) vals[g.dim] = [...new Set([...(vals[g.dim] ?? []), ...g.values])];
  const masques = masquesFor(s, metier).map((m) => ({ code: m.code, label: m.label, dims: m.grilles.map((c) => grilles.find((g) => g.code === c)?.dim ?? 0).filter(Boolean) }));
  return { actif: d.actif, noms: d.noms, nb: d.nb, masques, vals };
}

/** Pour chaque article : masque (le sien ou celui de son générique) et valeur de chaque dimension. */
export async function dimInfos(tenantId: string): Promise<Map<string, DimInfo>> {
  const prods = await db.query.products.findMany({ where: eq(schema.products.tenantId, tenantId), columns: { id: true, parentId: true, variant: true, profile: true } });
  const byId = new Map(prods.map((p) => [p.id, p]));
  const out = new Map<string, DimInfo>();
  for (const p of prods) {
    const parent = p.parentId ? byId.get(p.parentId) : undefined;
    const axes = parent ? lireAxes(parent.profile) : [];
    const dimVals: Record<number, string> = {};
    (p.variant?.values ?? []).forEach((v, i) => { if (axes[i]) dimVals[axes[i].dim] = v; });
    const m = (parent ?? p).profile.masque;
    out.set(p.id, { masque: typeof m === "string" ? m : "", dimVals });
  }
  return out;
}

