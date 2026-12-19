// Code article et code client : automatique (préfixe + compteur) ou saisi à la main,
// selon Paramètres société > Articles / Clients et fournisseurs.
// Changer de mode ne modifie jamais les codes existants : le compteur repart après le plus grand code du même préfixe.
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { TenantSettings } from "@/lib/metiers";
import { comptesFor, soc, socBool, socNum, socStr } from "@/lib/societe";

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

// ---- Fournisseurs : même mécanique que les clients (préfixe + compteur), réglée dans Clients et fournisseurs ----
export function confFournisseur(s: TenantSettings): CodeConf {
  return {
    auto: soc(s, "clients", "numerotationF") !== false,
    prefix: socStr(s, "clients", "prefixeF") || "F",
    width: Math.min(10, Math.max(1, socNum(s, "clients", "longueurF") || 4)),
    next: Math.max(0, socNum(s, "clients", "prochainF") || 0),
  };
}
export async function prochainsCodesFournisseurs(tenantId: string, s: TenantSettings, count = 1) {
  const rows = await db.select({ code: schema.customers.code }).from(schema.customers).where(and(eq(schema.customers.tenantId, tenantId), eq(schema.customers.type, "fournisseur")));
  return suivant(rows.map((r) => r.code), confFournisseur(s), count);
}
export async function codeFournisseurPris(tenantId: string, code: string, exceptId?: string) {
  const c = await db.query.customers.findFirst({ where: and(eq(schema.customers.tenantId, tenantId), eq(schema.customers.type, "fournisseur"), eq(schema.customers.code, code)), columns: { id: true, name: true } });
  return c && c.id !== exceptId ? c.name : null;
}

// ---- Codes auxiliaires (comptabilité) : un compte auxiliaire par client et par fournisseur ----
export type TypeAux = "client" | "fournisseur";
/** Code auxiliaire proposé : préfixe + chiffres du code du tiers (sans chiffre : le code lui-même), complété à la longueur réglée. */
export function auxDepuisCode(s: TenantSettings, type: TypeAux, code: string | null | undefined) {
  const c = comptesFor(s);
  const pre = (type === "client" ? c.auxPrefixeClient : c.auxPrefixeFournisseur).toUpperCase().replace(/[^A-Z0-9]/g, "");
  const chiffres = (code ?? "").replace(/\D/g, "");
  const corps = chiffres ? chiffres.replace(/^0+(?=\d)/, "").padStart(Math.max(1, c.auxLongueur - pre.length), "0") : (code ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return (pre + corps).slice(0, 15);
}
export async function auxPris(tenantId: string, type: TypeAux, aux: string, exceptId?: string) {
  const rows = await db.select({ id: schema.customers.id, name: schema.customers.name }).from(schema.customers)
    .where(and(eq(schema.customers.tenantId, tenantId), eq(schema.customers.type, type), sql`${schema.customers.profile}->>'codeAux' = ${aux}`));
  const r = rows.find((x) => x.id !== exceptId);
  return r ? r.name : null;
}
/** Code auxiliaire à enregistrer : saisi (mode manuel), sinon généré, avec un suffixe si le code proposé est déjà pris. */
export async function codeAuxFinal(tenantId: string, s: TenantSettings, type: TypeAux, code: string | null | undefined, saisi: string, exceptId?: string): Promise<{ aux: string; error?: undefined } | { error: string; aux?: undefined }> {
  const auto = comptesFor(s).auxAuto;
  const net = saisi.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 15);
  if (!auto) {
    if (!net) return { aux: "" };
    const who = await auxPris(tenantId, type, net, exceptId);
    return who ? { error: `Le code auxiliaire ${net} est déjà utilisé par « ${who} »` } : { aux: net };
  }
  const base = auxDepuisCode(s, type, code);
  if (!base) return { aux: "" };
  let aux = base;
  for (let i = 2; await auxPris(tenantId, type, aux, exceptId); i++) aux = (base + String(i)).slice(0, 15);
  return { aux };
}

/** Nombre de codes déjà créés par type : au-delà de zéro, la longueur du code ne peut plus que grandir (jamais diminuer). */
export async function codesExistants(tenantId: string): Promise<{ client: number; fournisseur: number }> {
  const rows = await db.select({ type: schema.customers.type, n: sql<number>`count(*)::int` }).from(schema.customers)
    .where(and(eq(schema.customers.tenantId, tenantId), sql`${schema.customers.code} is not null and ${schema.customers.code} <> ''`))
    .groupBy(schema.customers.type);
  const g = (t: string) => rows.find((r) => r.type === t)?.n ?? 0;
  return { client: g("client"), fournisseur: g("fournisseur") };
}
