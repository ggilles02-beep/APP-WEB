"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { articlesMouvementes } from "@/lib/mouvements";

export type SuppEtat = { ok?: string; erreur?: string } | null;

/** Supprime les articles choisis qui ne sont pas mouvementés (eux et leurs articles dimensionnés). Les autres sont refusés. */
export async function supprimerEnSerie(ids: string[]): Promise<SuppEtat> {
  const { user, tenant } = await requireManager();
  if (!ids.length) return { erreur: "Aucun article sélectionné." };
  const list = await db.query.products.findMany({
    where: and(eq(schema.products.tenantId, tenant.id), isNull(schema.products.parentId), inArray(schema.products.id, ids.slice(0, 2000))),
    columns: { id: true, sku: true, name: true },
  });
  const kids = await db.query.products.findMany({
    where: and(eq(schema.products.tenantId, tenant.id), inArray(schema.products.parentId, list.length ? list.map((p) => p.id) : ["00000000-0000-0000-0000-000000000000"])),
    columns: { id: true, parentId: true },
  });
  const mouv = await articlesMouvementes(tenant.id);
  const bouge = (id: string) => mouv.has(id) || kids.some((k) => k.parentId === id && mouv.has(k.id));
  const ok = list.filter((p) => !bouge(p.id));
  const refus = list.length - ok.length;
  if (!ok.length) return { erreur: "Aucun des articles choisis ne peut être supprimé : ils sont tous mouvementés." };
  const nKids = kids.filter((k) => ok.some((p) => p.id === k.parentId)).length;
  const okIds = ok.map((p) => p.id);
  await db.delete(schema.products).where(and(eq(schema.products.tenantId, tenant.id), inArray(schema.products.parentId, okIds)));
  await db.delete(schema.products).where(and(eq(schema.products.tenantId, tenant.id), inArray(schema.products.id, okIds)));
  const noms = ok.slice(0, 15).map((p) => `${p.sku ? p.sku + " " : ""}${p.name}`).join(", ");
  await logEvent({
    tenantId: tenant.id, userId: user.id, userName: user.name, type: "article",
    message: `Suppression en série : ${ok.length} article(s)${nKids ? ` et ${nKids} dimensionné(s)` : ""} : ${noms}${ok.length > 15 ? "…" : ""}`,
  });
  revalidatePath("/app/articles");
  const s = (n: number) => (n > 1 ? "s" : "");
  return {
    ok: `${ok.length} article${s(ok.length)} supprimé${s(ok.length)}${nKids ? ` (et ${nKids} article${s(nKids)} dimensionné${s(nKids)})` : ""}.` +
      (refus ? ` ${refus} article${s(refus)} mouvementé${s(refus)} conservé${s(refus)}.` : ""),
  };
}

/** Désactive les articles choisis (et leurs dimensionnés) : solution pour les articles mouvementés. */
export async function desactiverEnSerie(ids: string[]): Promise<SuppEtat> {
  const { user, tenant } = await requireManager();
  if (!ids.length) return { erreur: "Aucun article sélectionné." };
  const ids2 = ids.slice(0, 2000);
  const r = await db.update(schema.products).set({ active: false, updatedAt: new Date(), updatedBy: user.name })
    .where(and(eq(schema.products.tenantId, tenant.id), isNull(schema.products.parentId), inArray(schema.products.id, ids2))).returning({ id: schema.products.id });
  if (r.length) await db.update(schema.products).set({ active: false }).where(and(eq(schema.products.tenantId, tenant.id), inArray(schema.products.parentId, r.map((x) => x.id))));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "article", message: `Désactivation en série : ${r.length} article(s) mouvementé(s).` });
  revalidatePath("/app/articles");
  return { ok: `${r.length} article${r.length > 1 ? "s" : ""} désactivé${r.length > 1 ? "s" : ""} : ils ne sont plus proposés en caisse, leur historique est conservé.` };
}
