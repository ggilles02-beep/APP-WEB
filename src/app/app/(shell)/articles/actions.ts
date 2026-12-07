"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { addMovement } from "@/lib/stock";
import { parseEuros } from "@/lib/money";
import { readCustomFields } from "@/lib/custom-fields";

export async function saveProduct(form: FormData) {
  const { user, tenant } = await requireManager();
  const id = String(form.get("id") ?? "");
  const categoryId = String(form.get("categoryId") ?? "") || null;
  if (categoryId) {
    const cat = await db.query.categories.findFirst({
      where: and(eq(schema.categories.id, categoryId), eq(schema.categories.tenantId, tenant.id)),
    });
    if (!cat) throw new Error("Catégorie inconnue");
  }
  const stockRaw = String(form.get("stock") ?? "").trim();
  const type = String(form.get("type") ?? "produit");
  const values = {
    name: String(form.get("name") ?? "").trim() || "Sans nom",
    sku: String(form.get("sku") ?? "").trim() || null,
    type: tenant.settings.productTypes.includes(type as never) ? type : tenant.settings.productTypes[0],
    categoryId,
    priceCents: parseEuros(String(form.get("price") ?? "")),
    costCents: String(form.get("cost") ?? "").trim() ? parseEuros(String(form.get("cost"))) : null,
    vatRate: Number(form.get("vatRate") ?? tenant.settings.vatRates[0]),
    stock: tenant.settings.modules.stock && stockRaw !== "" ? Number(stockRaw.replace(",", ".")) : null,
    active: form.get("active") === "on",
    attributes: readCustomFields(tenant.settings.productFields, form),
  };
  // Le stock passe par un mouvement « ajustement » pour garder l'historique.
  const { stock, ...rest } = values;
  let productId = id;
  let previous: number | null = null;
  if (id) {
    const before = await db.query.products.findFirst({
      where: and(eq(schema.products.id, id), eq(schema.products.tenantId, tenant.id)),
    });
    if (!before) throw new Error("Article introuvable");
    previous = before.stock;
    await db.update(schema.products).set(stock === null ? { ...rest, stock: null } : rest).where(eq(schema.products.id, id));
  } else {
    const [created] = await db.insert(schema.products).values({ ...rest, tenantId: tenant.id }).returning();
    productId = created.id;
  }
  if (stock !== null && stock !== previous) {
    await addMovement({ tenantId: tenant.id, userId: user.id, productId, type: "ajustement", quantity: stock, note: "Saisie dans la fiche article" });
  }
  revalidatePath("/app/articles");
  redirect("/app/articles");
}

export async function saveCategory(form: FormData) {
  const { tenant } = await requireManager();
  const name = String(form.get("name") ?? "").trim();
  if (!name) return;
  await db.insert(schema.categories).values({
    tenantId: tenant.id,
    name,
    color: String(form.get("color") ?? "#64748b"),
  });
  revalidatePath("/app/articles");
}

export async function deleteCategory(form: FormData) {
  const { tenant } = await requireManager();
  await db
    .delete(schema.categories)
    .where(and(eq(schema.categories.id, String(form.get("id"))), eq(schema.categories.tenantId, tenant.id)));
  revalidatePath("/app/articles");
}
