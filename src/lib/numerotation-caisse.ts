import { sql } from "drizzle-orm";

// Numérotation et chaîne d'empreintes propres à chaque caisse (GYL 13 déc.) : une caisse coupée du réseau
// garde sa propre série, donc aucune collision de numéros entre caisses. La première empreinte d'une caisse
// reprend la dernière de l'ancienne chaîne unique du commerce, qui reste intacte.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function prochainNumeroCaisse(tx: any, tenantId: string, caisse: string): Promise<{ n: number; prev: string }> {
  const r = await tx.execute(sql`
    INSERT INTO caisse_compteurs (tenant_id, caisse, last_number, last_hash)
    VALUES (${tenantId}, ${caisse}, 1, (SELECT last_sale_hash FROM tenants WHERE id = ${tenantId}))
    ON CONFLICT (tenant_id, caisse) DO UPDATE SET last_number = caisse_compteurs.last_number + 1
    RETURNING last_number, last_hash`);
  const row = (r.rows ?? r)[0] as { last_number: number; last_hash: string };
  return { n: row.last_number, prev: row.last_hash };
}

export async function enregistrerEmpreinteCaisse(tx: any, tenantId: string, caisse: string, hash: string) {
  await tx.execute(sql`UPDATE caisse_compteurs SET last_hash = ${hash} WHERE tenant_id = ${tenantId} AND caisse = ${caisse}`);
}

/** Numéro affiché d'un ticket : « C01-000123 » (série de la caisse), ou le numéro d'origine pour l'ancienne série. */
export function refTicket(s: { number: number; caisse?: string | null; caisseNumber?: number | null }): string {
  return s.caisse && s.caisseNumber ? `${s.caisse}-${String(s.caisseNumber).padStart(6, "0")}` : String(s.number);
}
