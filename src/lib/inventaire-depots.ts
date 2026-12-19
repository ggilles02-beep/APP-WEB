import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { depotsInfo, stockParDepot } from "@/lib/transferts";

export const listeDepots = (v: string | null | undefined) => (v ?? "").split(",").map((x) => x.trim()).filter(Boolean);

/** Stock actuel des articles dans les dépôts inventoriés : par dépôt et cumulé (GYL 12 déc.). Sans dépôt (anciens inventaires), le stock total. */
export async function stockDesDepots(tenantId: string, ids: string[], depots: string[]) {
  const t = await db.query.tenants.findFirst({ where: eq(schema.tenants.id, tenantId), columns: { settings: true } });
  const par = t ? await stockParDepot(tenantId, t.settings, ids) : new Map<string, Map<string, number>>();
  const res = new Map<string, { cumul: number; parDepot: Map<string, number> }>();
  for (const id of ids) {
    const m = par.get(id) ?? new Map<string, number>();
    const parDepot = new Map(depots.map((d) => [d, m.get(d) ?? 0] as const));
    res.set(id, { cumul: Math.round([...parDepot.values()].reduce((a, b) => a + b, 0) * 1000) / 1000, parDepot });
  }
  return res;
}

/** Les dépôts demandés doivent appartenir à l'établissement ; sinon le dépôt principal de l'établissement. */
export function depotsValides(settings: Parameters<typeof depotsInfo>[0], etab: string, voulus: string[]) {
  const siens = depotsInfo(settings).filter((d) => d.etablissement === etab).map((d) => d.code);
  const ok = voulus.filter((d) => siens.includes(d));
  return ok.length ? ok : siens.slice(0, 1);
}
