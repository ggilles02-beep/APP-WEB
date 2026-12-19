import type { TenantSettings } from "./metiers";
import { etablissementsFor } from "./societe";
import { stockParDepot } from "./transferts";

/** Codes d'établissements demandés (paramètre `etab`, séparés par des virgules), limités à ceux qui existent. */
export function codesEtab(param: string | undefined, s: TenantSettings): string[] {
  const { etablissements } = etablissementsFor(s);
  return (param ?? "").split(",").map((x) => x.trim()).filter((c) => etablissements.some((e) => e.code === c));
}

/** Stock de chaque article dans les dépôts des établissements choisis (le transit n'est dans aucun). */
export async function quantitesEtab(tenantId: string, s: TenantSettings, codes: string[]): Promise<Map<string, number>> {
  const depots = new Set(etablissementsFor(s).depots.filter((d) => codes.includes(d.etablissement)).map((d) => d.code));
  const out = new Map<string, number>();
  for (const [id, m] of await stockParDepot(tenantId, s)) {
    let q = 0;
    for (const [d, v] of m) if (depots.has(d)) q += v;
    out.set(id, Math.round(q * 1000) / 1000);
  }
  return out;
}
