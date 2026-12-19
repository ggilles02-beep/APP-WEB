import { tempsDefaut } from "@/lib/temps-service";
import { redirect } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { enVente } from "@/lib/articles";
import { lireGroupes, partagesDe } from "@/lib/groupes-options";
import { sallesFor } from "@/lib/salle";
import { CommandeTablette } from "./CommandeTablette";

export default async function TablePage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const { user, tenant } = await requireUser();
  const s = tenant.settings;
  if (!s.modules.mobilite || tenant.metier !== "restauration") redirect("/app");
  const code = String((await searchParams).code ?? "").slice(0, 20);
  if (!code) redirect("/app/mobilite");
  const [cats, prods, tt] = await Promise.all([
    db.query.categories.findMany({ where: eq(schema.categories.tenantId, tenant.id), orderBy: asc(schema.categories.position) }),
    db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenant.id), eq(schema.products.active, true)), orderBy: asc(schema.products.name) }),
    db.query.tableTickets.findFirst({ where: and(eq(schema.tableTickets.tenantId, tenant.id), eq(schema.tableTickets.tableCode, code)) }),
  ]);
  if (!tt) redirect("/app/mobilite");
  const partages = partagesDe(s);
  const declines = new Set(prods.filter((p) => p.parentId).map((p) => p.parentId!));
  const vendables = prods.filter((p) => enVente(p.profile) && !p.parentId && !declines.has(p.id));
  return (
    <CommandeTablette
      key={code}
      table={code}
      serveur={user.name}
      covers={tt.covers}
      lignesInit={tt.lines}
      discountCents={tt.discountCents}
      customerId={tt.customerId}
      extra={tt.extra ?? {}}
      tables={sallesFor(s).flatMap((x) => x.tables.map((t) => t.code))}
      categories={cats.filter((c) => c.active).map((c) => ({ id: c.id, name: c.name, color: c.color }))}
      produits={vendables.map((p) => ({ id: p.id, name: p.name, priceCents: p.priceCents, categoryId: p.categoryId, groupes: lireGroupes(p.profile.groupesOptions, partages), tempsDef: tempsDefaut(p.attributes.temps) }))}
    />
  );
}
