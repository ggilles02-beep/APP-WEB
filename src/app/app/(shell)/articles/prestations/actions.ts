"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { confArticle, prochainsCodesArticles } from "@/lib/codes";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { parseEuros } from "@/lib/money";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const BASE = "/app/articles/prestations";

/** Crée ou modifie une prestation (article de type « prestation », sans stock). */
export async function enregistrerPrestation(f: FormData) {
  const { tenant } = await requireManager();
  const id = str(f, "id");
  const name = str(f, "name").slice(0, 120);
  if (!name) redirect(`${BASE}?err=nom`);
  if (!/^\d+([.,]\d{1,2})?$/.test(str(f, "prix").replace(/\s/g, ""))) redirect(`${BASE}?err=prix`);
  const prix = parseEuros(str(f, "prix"));
  const vat = Number(str(f, "tva"));
  if (!tenant.settings.vatRates.includes(vat)) redirect(`${BASE}?err=tva`);
  const duree = Math.max(0, Math.min(1440, Math.round(Number(str(f, "duree").replace(",", ".")) || 0)));
  let sku: string | null = str(f, "sku").slice(0, 40) || null;
  if (!id && !sku && confArticle(tenant.settings).auto) sku = (await prochainsCodesArticles(tenant.id, tenant.settings))[0] ?? null;
  if (!sku) redirect(`${BASE}?err=code`);
  {
    const dup = await db.query.products.findFirst({ where: and(eq(schema.products.tenantId, tenant.id), eq(schema.products.sku, sku), isNull(schema.products.parentId), id ? ne(schema.products.id, id) : undefined), columns: { id: true } });
    if (dup) redirect(`${BASE}?err=codepris`);
  }
  const famille = str(f, "famille").slice(0, 80);
  const prestataire = str(f, "prestataire").slice(0, 60);
  const active = f.get("active") === "on";
  if (id) {
    const p = await db.query.products.findFirst({ where: and(eq(schema.products.id, id), eq(schema.products.tenantId, tenant.id)) });
    if (!p || p.type !== "prestation") redirect(BASE);
    await db.update(schema.products).set({
      name, sku, priceCents: prix, vatRate: vat, active,
      attributes: { ...p.attributes, duree: duree || undefined },
      profile: { ...p.profile, famille, prestataire, duree: duree ? String(duree) : "" },
    }).where(eq(schema.products.id, id));
  } else {
    await db.insert(schema.products).values({
      tenantId: tenant.id, name, sku, type: "prestation", priceCents: prix, vatRate: vat, stock: null, active,
      attributes: duree ? { duree } : {}, profile: { famille, prestataire, duree: duree ? String(duree) : "" },
    });
  }
  revalidatePath("/app", "layout");
  redirect(`${BASE}?ok=${id ? "modif" : "cree"}`);
}

/** Supprime une prestation jamais vendue ; déjà vendue, elle est désactivée (historique des tickets conservé). */
export async function supprimerPrestation(f: FormData) {
  const { tenant } = await requireManager();
  const id = str(f, "id");
  const p = await db.query.products.findFirst({ where: and(eq(schema.products.id, id), eq(schema.products.tenantId, tenant.id)) });
  if (!p || p.type !== "prestation") redirect(BASE);
  const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(schema.saleLines).where(eq(schema.saleLines.productId, id));
  const [{ r }] = await db.select({ r: sql<number>`count(*)` }).from(schema.appointments).where(eq(schema.appointments.productId, id));
  if (Number(n) > 0 || Number(r) > 0) {
    await db.update(schema.products).set({ active: false }).where(eq(schema.products.id, id));
    revalidatePath("/app", "layout");
    redirect(`${BASE}?ok=desactivee`);
  }
  await db.delete(schema.products).where(eq(schema.products.id, id));
  revalidatePath("/app", "layout");
  redirect(`${BASE}?ok=supprimee`);
}
