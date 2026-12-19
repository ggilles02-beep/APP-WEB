import { and, asc, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { enVente } from "@/lib/articles";
import { remiseMaxDe } from "@/lib/droits";
import { naturesActives } from "@/lib/negoce";
import { CommandeCommercial } from "./CommandeCommercial";

/** Prise de commande chez le client (détail et négoce) : données du catalogue et des clients. */
export async function Commerciaux() {
  const { user, tenant, d } = await requireUser();
  const [cats, prods, clients] = await Promise.all([
    db.query.categories.findMany({ where: eq(schema.categories.tenantId, tenant.id), orderBy: asc(schema.categories.position) }),
    db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenant.id), eq(schema.products.active, true)), orderBy: asc(schema.products.name) }),
    db.query.customers.findMany({ where: and(eq(schema.customers.tenantId, tenant.id), eq(schema.customers.type, "client"), isNull(schema.customers.anonymizedAt), eq(schema.customers.closed, false)), orderBy: asc(schema.customers.name), limit: 1000 }),
  ]);
  const declines = new Set(prods.filter((p) => p.parentId).map((p) => p.parentId!));
  const vendables = prods.filter((p) => enVente(p.profile) && !declines.has(p.id));
  const natures = naturesActives(tenant.settings.company);
  return (
    <CommandeCommercial
      shopName={tenant.name}
      commercial={user.name}
      remiseMax={remiseMaxDe(d)}
      natures={(["devis", "commande"] as const).filter((n) => natures.includes(n))}
      categories={cats.filter((c) => c.active).map((c) => ({ id: c.id, name: c.name, color: c.color }))}
      produits={vendables.map((p) => ({ id: p.id, name: p.name, sku: p.sku, priceCents: p.priceCents, categoryId: p.categoryId, stock: p.stock }))}
      clients={clients.map((c) => ({ id: c.id, name: c.name, code: c.code ?? "", phone: c.phone ?? "" }))}
    />
  );
}
