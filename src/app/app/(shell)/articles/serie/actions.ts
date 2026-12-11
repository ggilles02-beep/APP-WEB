"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { propager } from "@/lib/declinaisons";
import { logEvent } from "@/lib/events";
import { appliquer, rienAChanger, type Changements, type SerieRow } from "@/lib/serie";

export type SerieEtat = { ok?: string; erreur?: string } | null;

export async function modifierEnSerie(ids: string[], c: Changements): Promise<SerieEtat> {
  const { user, tenant } = await requireManager();
  if (!ids.length) return { erreur: "Aucun article sélectionné." };
  if (rienAChanger(c)) return { erreur: "Choisis au moins une modification." };
  if (c.vatRate !== undefined && !tenant.settings.vatRates.includes(c.vatRate)) return { erreur: "Taux de TVA inconnu." };
  if (c.categoryId) {
    const cat = await db.query.categories.findFirst({ where: and(eq(schema.categories.tenantId, tenant.id), eq(schema.categories.id, c.categoryId)) });
    if (!cat) return { erreur: "Catégorie introuvable." };
  }
  const list = await db.query.products.findMany({
    where: and(eq(schema.products.tenantId, tenant.id), isNull(schema.products.parentId), inArray(schema.products.id, ids.slice(0, 2000))),
  });
  const by = user.name;
  let n = 0;
  let fils = 0;
  for (const prod of list) {
    const row: SerieRow = {
      id: prod.id, sku: prod.sku ?? "", name: prod.name, categoryId: prod.categoryId ?? "", priceCents: prod.priceCents,
      vatRate: prod.vatRate, costCents: prod.costCents, active: prod.active, kids: 0,
      p: Object.fromEntries(Object.entries(prod.profile).filter(([, v]) => typeof v === "string" || typeof v === "boolean")) as Record<string, string | boolean>,
    };
    const r = appliquer(row, c);
    const profile = { ...prod.profile, ...r.p };
    const attributes = { ...prod.attributes };
    if (c.textes?.marque !== undefined) attributes.marque = r.p.marque || undefined;
    const [maj] = await db
      .update(schema.products)
      .set({
        categoryId: r.categoryId || null, vatRate: r.vatRate, priceCents: r.priceCents, costCents: r.costCents,
        active: r.active, profile, attributes, updatedAt: new Date(), updatedBy: by,
      })
      .where(eq(schema.products.id, prod.id))
      .returning();
    n++;
    fils += await propager(maj, by);
    // Réactivation : propager ne fait que désactiver, on réactive aussi les articles dimensionnés.
    if (c.active === true) await db.update(schema.products).set({ active: true }).where(and(eq(schema.products.tenantId, tenant.id), eq(schema.products.parentId, prod.id)));
  }
  await logEvent({
    tenantId: tenant.id, userId: user.id, userName: by, type: "article",
    message: `Modification en série : ${n} article(s)${fils ? ` et ${fils} article(s) dimensionné(s)` : ""}.`,
  });
  revalidatePath("/app/articles");
  return { ok: `${n} article${n > 1 ? "s" : ""} modifié${n > 1 ? "s" : ""}${fils ? `, ${fils} article${fils > 1 ? "s" : ""} dimensionné${fils > 1 ? "s" : ""} mis à jour` : ""}.` };
}
