"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { ref } from "@/lib/achats";
import { besoinsReassort, realise } from "@/lib/previsionnel";

/** Une commande fournisseur brouillon par fournisseur coché, avec les besoins prévisionnels. */
export async function commandesPrevision(f: FormData) {
  const { user, tenant, ecrire } = await requireUser();
  if (!ecrire) redirect("/app/statistiques/previsionnel/reassort?lecture=1");
  const choisis = new Set(f.getAll("fournisseur").map(String));
  const annee = Number(f.get("annee")) || new Date().getFullYear();
  const coef = Math.max(0.5, Math.min(3, Number(f.get("coef")) || 1));
  const besoins = await besoinsReassort(tenant, await realise(tenant, annee), coef);
  const faites: string[] = [];
  for (const fourn of choisis) {
    const lines = besoins.filter((l) => l.fournisseur === fourn).map((l) => ({ productId: l.productId, name: l.name, qty: l.besoin, received: 0, unitCostCents: l.paCents }));
    if (!lines.length) continue;
    const [r] = await db.select({ n: sql<number>`coalesce(max(${schema.purchaseOrders.number}), 0)::int` }).from(schema.purchaseOrders).where(eq(schema.purchaseOrders.tenantId, tenant.id));
    const [o] = await db.insert(schema.purchaseOrders).values({ tenantId: tenant.id, number: (r?.n ?? 0) + 1, supplier: fourn, lines, note: "Générée depuis les besoins du Prévisionnel", createdBy: user.name }).returning();
    faites.push(ref("C", o.number));
  }
  if (faites.length) await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Prévisionnel : ${faites.length} commande(s) fournisseur créée(s) : ${faites.join(", ")}` });
  revalidatePath("/app/achats", "layout");
  redirect(`/app/achats/consultation?type=commande&statut=brouillon&ok=${encodeURIComponent(`${faites.length} commande(s) générée(s) : ${faites.join(", ")}`)}`);
}
