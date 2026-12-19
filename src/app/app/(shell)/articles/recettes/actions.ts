"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { chargerRecettes } from "@/lib/recettes";

/** Enregistre comme référence le coût recalculé de toutes les fiches dont un ingrédient a changé de prix, et le reporte sur le prix de revient de l'article. */
export async function enregistrerNouveauxCouts() {
  const { tenant } = await requireManager();
  if (!tenant.settings.modules.recettes) redirect("/app/articles");
  const r = await chargerRecettes(tenant.id);
  for (const [productId, f] of r.ficheDe) {
    const a = r.analyser(productId);
    if (!a || a.cout.parUniteCents === f.coutEnregistreCents) continue;
    await db.update(schema.fichesTechniques).set({ coutEnregistreCents: a.cout.parUniteCents, enregistreLe: new Date() }).where(eq(schema.fichesTechniques.id, f.id));
    await db.execute(sql`update products set profile = coalesce(profile, '{}'::jsonb) || ${JSON.stringify({ revientCents: a.cout.parUniteCents })}::jsonb where id = ${productId} and tenant_id = ${tenant.id}`);
  }
  revalidatePath("/app/articles/recettes");
  redirect("/app/articles/recettes?ok=1");
}
