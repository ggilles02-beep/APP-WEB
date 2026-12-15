import { and, eq, isNull, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { knownSuppliers } from "@/lib/achats";

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Recherche assistée (GYL 12 déc.) : client, fournisseur ou article. Les débuts de mot passent d'abord, puis le reste. */
export async function GET(req: Request) {
  const { tenant } = await requireUser();
  const u = new URL(req.url);
  const type = u.searchParams.get("type");
  const q = norm(u.searchParams.get("q") ?? "");
  let items: { valeur: string; code: string; detail: string }[] = [];
  // Préfiltre en base (portable : lower + LIKE) ; les lettres à accent possible deviennent des jokers d'un caractère.
  // Le classement exact (sans accent, début de mot) se fait ensuite sur ces quelques lignes seulement.
  const motif = q ? `%${q.replace(/[%_\\]/g, "").replace(/[aeiouycn]/g, "_")}%` : "";
  if (type === "client") {
    const rows = await db.select({ name: schema.customers.name, code: schema.customers.code, ville: schema.customers.profile }).from(schema.customers)
      .where(and(eq(schema.customers.tenantId, tenant.id), eq(schema.customers.type, "client"), isNull(schema.customers.anonymizedAt), motif ? or(sql`lower(${schema.customers.name}) like ${motif}`, sql`lower(coalesce(${schema.customers.code}, '')) like ${motif}`) : undefined)).limit(q ? 1500 : 60);
    items = rows.map((r) => ({ valeur: r.name, code: r.code ?? "", detail: r.ville?.city ?? r.ville?.ville ?? "" }));
  } else if (type === "fournisseur") {
    items = (await knownSuppliers(tenant.id)).map((s) => ({ valeur: s, code: "", detail: "" }));
  } else if (type === "article") {
    const rows = await db.select({ name: schema.products.name, sku: schema.products.sku }).from(schema.products).where(and(eq(schema.products.tenantId, tenant.id), eq(schema.products.active, true), motif ? or(sql`lower(${schema.products.name}) like ${motif}`, sql`lower(coalesce(${schema.products.sku}, '')) like ${motif}`) : undefined)).limit(q ? 1500 : 60);
    items = rows.map((r) => ({ valeur: r.name, code: r.sku ?? "", detail: "" }));
  }
  const n = Math.min(300, Number(u.searchParams.get("n")) || 12);
  if (!q) return Response.json(items.slice(0, n));
  const mots = (s: string) => norm(s).split(/[\s,;·\-/]+/).filter(Boolean);
  const scored = items.map((i) => {
    const n = norm(i.valeur), c = norm(i.code);
    const rang = n.startsWith(q) || c.startsWith(q) ? 0 : mots(i.valeur).some((m) => m.startsWith(q)) ? 1 : n.includes(q) || c.includes(q) ? 2 : -1;
    return { i, rang };
  }).filter((x) => x.rang >= 0).sort((a, b) => a.rang - b.rang || a.i.valeur.localeCompare(b.i.valeur, "fr"));
  return Response.json(scored.slice(0, n).map((x) => x.i));
}
