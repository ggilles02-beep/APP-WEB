"use server";

import { and, eq, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { caissesFor } from "@/lib/metiers";
import { codesArticle } from "@/lib/achats";
import { flag } from "@/lib/articles";
import { instantParis, prixEtiquette } from "@/lib/promotions";
import { attrsProduit, chargerPromos } from "@/lib/promotions-serveur";
import { depotCaisse, etablissementDeCaisse } from "@/lib/depots-caisse";

export type PrixBorne = { ok: true; nom: string; prixCents: number; promoCents: number | null; unite: string } | { ok: false };

/** Borne de prix : article trouvé par code-barres, référence ou autre code ; prix TTC et prix promo du lieu de la caisse. */
export async function prixBorne(code: string, caisseCode: string): Promise<PrixBorne> {
  const { tenant } = await requireUser();
  const c = String(code ?? "").trim().slice(0, 60);
  if (!c) return { ok: false };
  const P = schema.products;
  const trouves = await db
    .select()
    .from(P)
    .where(and(eq(P.tenantId, tenant.id), eq(P.active, true), or(
      sql`lower(${P.sku}) = lower(${c})`,
      sql`${P.profile}->>'codeBarre' = ${c}`,
      sql`${P.attributes}->>'code_barre' = ${c}`,
      sql`${P.profile}->>'autresCodes' ilike ${"%" + c + "%"}`,
    )))
    .limit(10);
  const p = trouves.find((x) => {
    if (x.sku?.toLowerCase() === c.toLowerCase()) return true;
    const { ean, codes } = codesArticle(x.profile as Record<string, unknown>, x.attributes as Record<string, unknown>);
    return ean === c || codes.includes(c);
  });
  if (!p) return { ok: false };
  const parent = p.parentId ? await db.query.products.findFirst({ where: and(eq(P.tenantId, tenant.id), eq(P.id, p.parentId)) }) : null;
  const caisse = caissesFor(tenant.settings).find((x) => x.code === caisseCode);
  const promos = await chargerPromos(tenant.id, { actives: true });
  const lieu = caisse ? { etablissement: etablissementDeCaisse(tenant.settings, caisse), depot: depotCaisse(tenant.settings, caisse) } : undefined;
  const promoCents = promos.length
    ? prixEtiquette(promos, { productId: p.id, parentId: p.parentId, attrs: attrsProduit(p, parent ?? null), prixCents: p.priceCents, remisableLigne: flag(p.profile, "remisableLigne") }, instantParis(), lieu)
    : null;
  const nom = p.variant?.values?.length && parent ? `${parent.name} ${p.variant.values.join(" ")}` : p.name;
  return { ok: true, nom, prixCents: p.priceCents, promoCents, unite: p.type === "poids" ? "/kg" : "" };
}
