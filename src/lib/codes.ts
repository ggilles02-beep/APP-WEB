// Code article et code client : automatique (préfixe + compteur) ou saisi à la main,
// selon Paramètres société > Articles / Clients et fournisseurs.
// Changer de mode ne modifie jamais les codes existants : le compteur repart après le plus grand code du même préfixe.
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { TenantSettings } from "@/lib/metiers";
import { soc, socBool, socNum, socStr } from "@/lib/societe";

export type CodeConf = { auto: boolean; prefix: string; width: number; next: number };

export function confArticle(s: TenantSettings): CodeConf {
  return {
    auto: socBool(s, "articles", "codeAuto"),
    prefix: socStr(s, "articles", "prefixe"),
    width: Math.min(10, Math.max(1, socNum(s, "articles", "longueur") || 5)),
    next: Math.max(0, socNum(s, "articles", "prochain") || 0),
  };
}
export function confClient(s: TenantSettings): CodeConf {
  return {
    auto: soc(s, "clients", "numerotation") !== false,
    prefix: socStr(s, "clients", "prefixe") || "CLI",
    width: Math.min(10, Math.max(1, socNum(s, "clients", "longueur") || 6)),
    next: Math.max(0, socNum(s, "clients", "prochain") || 0),
  };
}

function suivant(codes: (string | null)[], c: CodeConf, count = 1) {
  const re = new RegExp(`^${c.prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\d+)$`);
  const max = Math.max(0, ...codes.map((x) => Number(x?.match(re)?.[1] ?? 0)));
  const start = Math.max(max + 1, c.next);
  return Array.from({ length: count }, (_, i) => c.prefix + String(start + i).padStart(c.width, "0"));
}

/** Prochains codes articles (pour une création ou un import). */
export async function prochainsCodesArticles(tenantId: string, s: TenantSettings, count = 1) {
  const rows = await db.select({ code: schema.products.sku }).from(schema.products).where(eq(schema.products.tenantId, tenantId));
  return suivant(rows.map((r) => r.code), confArticle(s), count);
}
export async function prochainsCodesClients(tenantId: string, s: TenantSettings, count = 1) {
  const rows = await db.select({ code: schema.customers.code }).from(schema.customers).where(and(eq(schema.customers.tenantId, tenantId), eq(schema.customers.type, "client")));
  return suivant(rows.map((r) => r.code), confClient(s), count);
}

export async function codeClientPris(tenantId: string, code: string, exceptId?: string) {
  const c = await db.query.customers.findFirst({ where: and(eq(schema.customers.tenantId, tenantId), eq(schema.customers.code, code)), columns: { id: true, name: true } });
  return c && c.id !== exceptId ? c.name : null;
}
