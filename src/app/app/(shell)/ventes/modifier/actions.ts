"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager, requireUser } from "@/lib/auth";
import { cancelSale } from "@/lib/sales";
import { freeFields } from "@/lib/navigation";

// Ces modifications ne touchent ni aux montants ni aux articles (données fiscales inaltérables) :
// seuls le client, le vendeur, les champs libres et le moyen de paiement (avant clôture) sont modifiables.

async function loadSale(tenantId: string, id: string) {
  const sale = await db.query.sales.findFirst({ where: and(eq(schema.sales.id, id), eq(schema.sales.tenantId, tenantId)) });
  if (!sale) throw new Error("Ticket introuvable");
  return sale;
}

function back(action: string, number: number, msg: string) {
  revalidatePath("/app", "layout");
  redirect(`/app/ventes/modifier?action=${action}&ticket=${number}&ok=${encodeURIComponent(msg)}`);
}

export async function annulerTicket(form: FormData) {
  const { user, tenant } = await requireManager();
  const sale = await loadSale(tenant.id, String(form.get("saleId")));
  let msg: string;
  try {
    const c = await cancelSale(tenant.id, user.id, sale.id, String(form.get("motif") ?? "").trim());
    msg = `Ticket N° ${sale.number} annulé par le ticket N° ${c.number}`;
  } catch (e) {
    redirect(`/app/ventes/modifier?action=annulation&ticket=${sale.number}&err=${encodeURIComponent((e as Error).message)}`);
  }
  back("annulation", sale.number, msg);
}

export async function rattacherClient(form: FormData) {
  const { tenant } = await requireUser();
  const sale = await loadSale(tenant.id, String(form.get("saleId")));
  const customerId = String(form.get("customerId") ?? "") || null;
  if (customerId) {
    const c = await db.query.customers.findFirst({
      where: and(eq(schema.customers.id, customerId), eq(schema.customers.tenantId, tenant.id)),
    });
    if (!c) throw new Error("Client introuvable");
  }
  await db.update(schema.sales).set({ customerId }).where(eq(schema.sales.id, sale.id));
  back("client", sale.number, "Client enregistré");
}

export async function changerVendeur(form: FormData) {
  const { tenant } = await requireManager();
  const sale = await loadSale(tenant.id, String(form.get("saleId")));
  const userId = String(form.get("userId"));
  const u = await db.query.users.findFirst({ where: and(eq(schema.users.id, userId), eq(schema.users.tenantId, tenant.id)) });
  if (!u) throw new Error("Vendeur introuvable");
  await db.update(schema.sales).set({ userId }).where(eq(schema.sales.id, sale.id));
  back("vendeur", sale.number, `Vendeur changé : ${u.name}`);
}

export async function modifierLibres(form: FormData) {
  const { tenant } = await requireUser();
  const sale = await loadSale(tenant.id, String(form.get("saleId")));
  const extra = { ...sale.extra };
  for (const f of freeFields(tenant.metier, tenant.settings)) {
    const v = String(form.get(`f_${f.key}`) ?? "").trim();
    if (v) extra[f.key] = v;
    else delete extra[f.key];
  }
  await db.update(schema.sales).set({ extra }).where(eq(schema.sales.id, sale.id));
  back("libres", sale.number, "Informations enregistrées");
}

export async function modifierReglement(form: FormData) {
  const { tenant } = await requireManager();
  const sale = await loadSale(tenant.id, String(form.get("saleId")));
  if (sale.closureId) {
    redirect(`/app/ventes/modifier?action=reglement&ticket=${sale.number}&err=${encodeURIComponent("Journée déjà clôturée : règlement non modifiable")}`);
  }
  const method = String(form.get("method"));
  if (!tenant.settings.paymentMethods.includes(method)) throw new Error("Moyen de paiement non autorisé");
  await db
    .update(schema.payments)
    .set({ method })
    .where(and(eq(schema.payments.id, String(form.get("paymentId"))), eq(schema.payments.saleId, sale.id)));
  back("reglement", sale.number, "Règlement modifié");
}
