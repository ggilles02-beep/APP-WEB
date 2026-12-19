import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { listesArticlesFor } from "@/lib/societe";
import { fournisseursDe } from "@/lib/tiers";
import { famillesComptables } from "@/lib/familles-comptables";
import type { SerieRow } from "@/lib/serie";
import { SerieForm } from "./SerieForm";

export default async function ModificationSeriePage() {
  const { tenant } = await requireManager();
  const s = tenant.settings;
  const [cats, prods] = await Promise.all([
    db.query.categories.findMany({ where: eq(schema.categories.tenantId, tenant.id), orderBy: asc(schema.categories.position) }),
    db.query.products.findMany({ where: eq(schema.products.tenantId, tenant.id), orderBy: asc(schema.products.name) }),
  ]);
  const kids = new Map<string, number>();
  for (const x of prods) if (x.parentId) kids.set(x.parentId, (kids.get(x.parentId) ?? 0) + 1);
  const rows: SerieRow[] = prods
    .filter((x) => !x.parentId)
    .map((x) => ({
      id: x.id,
      sku: x.sku ?? "",
      name: x.name,
      categoryId: x.categoryId ?? "",
      priceCents: x.priceCents,
      vatRate: x.vatRate,
      costCents: x.costCents,
      active: x.active,
      kids: kids.get(x.id) ?? 0,
      p: Object.fromEntries(Object.entries(x.profile).filter(([, v]) => typeof v === "string" || typeof v === "boolean")) as Record<string, string | boolean>,
    }));
  const listes = listesArticlesFor(s);
  // Valeurs déjà présentes sur les articles, même si elles ne sont plus dans les listes de choix.
  const union = (champ: string, base: string[]) => [...new Set([...base, ...rows.map((r) => r.p[champ]).filter((v): v is string => typeof v === "string" && v !== "")])].sort((a, b) => a.localeCompare(b, "fr"));
  const valeurs = {
    rayons: union("rayon", listes.rayons),
    familles: union("famille", listes.familles),
    marques: union("marque", listes.marques),
    collections: union("collection", listes.collections),
    saisons: union("saison", listes.saisons),
    fournisseurs: union("fournisseur", (await fournisseursDe(tenant.id)).map((f) => f.name)),
    famillesCompta: union("familleComptable", (await famillesComptables(tenant.id, true)).map((f) => f.code)),
  };

  return (
    <>
      <div className="row">
        <h1>Modification en série des articles</h1>
      </div>
      <SerieForm rows={rows} categories={cats.map((c) => ({ id: c.id, name: c.name }))} valeurs={valeurs} vatRates={s.vatRates} />
    </>
  );
}
