"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { besoinsDe, prochainNumero, terminerOrdre } from "@/lib/fabrication";
import { logEvent } from "@/lib/events";
import { todayParis } from "@/lib/encaissements";

const nb = (v: FormDataEntryValue | null) => Number(String(v ?? "").replace(",", ".")) || 0;

export async function creerOrdre(f: FormData) {
  const { user, tenant, ecrire } = await requireRight("gestion");
  if (!tenant.settings.modules.recettes || !ecrire) redirect("/app/stock");
  const productId = String(f.get("productId") ?? ""), quantite = nb(f.get("quantite"));
  if (!productId || quantite <= 0) redirect("/app/stock/fabrication?err=champs");
  try { await besoinsDe(tenant.id, productId, quantite); } catch { redirect("/app/stock/fabrication?err=fiche"); }
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(f.get("datePrevue"))) ? String(f.get("datePrevue")) : todayParis();
  const number = await prochainNumero(tenant.id);
  await db.insert(schema.ordresFabrication).values({ tenantId: tenant.id, number, productId, quantite, datePrevue: date, note: String(f.get("note") ?? "").slice(0, 200), createdBy: user.name });
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "fabrication", message: `Ordre de fabrication ${number} créé` });
  revalidatePath("/app/stock/fabrication");
  redirect("/app/stock/fabrication?ok=cree");
}

export async function terminer(f: FormData) {
  const { user, tenant, ecrire } = await requireRight("gestion");
  if (!tenant.settings.modules.recettes || !ecrire) redirect("/app/stock");
  const id = String(f.get("id") ?? "");
  try { await terminerOrdre(tenant.id, user.id, id, nb(f.get("produite")), nb(f.get("pertes"))); }
  catch { redirect("/app/stock/fabrication?err=termine"); }
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "fabrication", message: `Ordre de fabrication terminé (${id.slice(0, 8)})` });
  revalidatePath("/app/stock/fabrication");
  redirect("/app/stock/fabrication?ok=termine");
}

export async function annuler(f: FormData) {
  const { tenant, ecrire } = await requireRight("gestion");
  if (!tenant.settings.modules.recettes || !ecrire) redirect("/app/stock");
  await db.update(schema.ordresFabrication).set({ statut: "annule" }).where(and(eq(schema.ordresFabrication.id, String(f.get("id") ?? "")), eq(schema.ordresFabrication.tenantId, tenant.id), eq(schema.ordresFabrication.statut, "lance")));
  revalidatePath("/app/stock/fabrication");
  redirect("/app/stock/fabrication?ok=annule");
}
