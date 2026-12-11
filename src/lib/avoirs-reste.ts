// GYL 11 déc. 21 h 53 : une pièce entièrement reprise dans un avoir n'est plus proposée comme source ;
// une reprise partielle ne propose que le reste. Seulement pour « Reprendre les lignes » et la Génération
// (Consultation, Modification et Duplication montrent toujours toutes les pièces).
import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";

export type DejaRepris = Map<string, Map<string, number>>;

/** Quantités déjà reprises par les avoirs d'une nature, par pièce d'origine (sourceIds) et article. */
export async function avoirsDeja(tenantId: string, nature: "avoir" | "avoir_stock" | "retour"): Promise<DejaRepris> {
  const deja: DejaRepris = new Map();
  const avs = await db.query.facturesFournisseurs.findMany({ where: and(eq(schema.facturesFournisseurs.tenantId, tenantId), eq(schema.facturesFournisseurs.type, nature), inArray(schema.facturesFournisseurs.status, ["a_payer", "payee"])) });
  for (const av of avs) for (const sid of av.sourceIds) {
    const m = deja.get(sid) ?? new Map<string, number>(); deja.set(sid, m);
    for (const l of av.lines) if (l.productId) m.set(l.productId, (m.get(l.productId) ?? 0) + l.qty);
  }
  return deja;
}

/** Lignes restant à reprendre d'une pièce d'origine. */
export function restesApres<L extends { productId: string; qty: number }>(deja: DejaRepris, sid: string, lines: L[]): L[] {
  const m = new Map(deja.get(sid) ?? []);
  return lines.map((l) => {
    const pris = Math.min(l.qty, m.get(l.productId) ?? 0);
    m.set(l.productId, (m.get(l.productId) ?? 0) - pris);
    return { ...l, qty: Math.round((l.qty - pris) * 1000) / 1000 };
  }).filter((l) => l.qty > 0);
}
