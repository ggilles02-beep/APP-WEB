"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import type { TenantSettings } from "@/lib/metiers";
import { db, schema } from "@/db";
import { requireManager, requireUser } from "@/lib/auth";
import { cancelSale } from "@/lib/sales";
import { freeFields } from "@/lib/navigation";
import { socStr } from "@/lib/societe";
import { droitsDe } from "@/lib/droits";
import { logEvent } from "@/lib/events";

// Ces modifications ne touchent ni aux montants ni aux articles (données fiscales inaltérables) :
// seuls le client, le vendeur, les champs libres et le moyen de paiement (avant clôture) sont modifiables.

type Ctx = { user: { id: string; role: string }; tenant: { id: string; settings: TenantSettings; metier: string } };
async function loadSale({ user, tenant }: Ctx, id: string, action: string) {
  const sale = await db.query.sales.findFirst({ where: and(eq(schema.sales.id, id), eq(schema.sales.tenantId, tenant.id)) });
  if (!sale) throw new Error("Ticket introuvable");
  const fail = (msg: string) => redirect(`/app/ventes/modifier?action=${action}&ticket=${sale.number}&err=${encodeURIComponent(msg)}`);
  if (!droitsDe(user, tenant.settings, tenant.metier).action(action === "annulation" ? "annulation" : "corrections")) fail("Tu n'as pas le droit de corriger un ticket (voir Paramètres > Administration > Droits et autorisations)");
  // Date de verrouillage (Paramètres société > Dates et exercice) : plus aucune correction avant.
  const lock = socStr(tenant.settings, "dates", "verrouillage");
  const day = sale.createdAt.toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" });
  if (lock && day <= lock) fail(`Période verrouillée jusqu'au ${lock.split("-").reverse().join("/")} : ce ticket ne peut plus être corrigé`);
  return sale;
}

function back(action: string, number: number, msg: string) {
  revalidatePath("/app", "layout");
  redirect(`/app/ventes/modifier?action=${action}&ticket=${number}&ok=${encodeURIComponent(msg)}`);
}

export async function annulerTicket(form: FormData) {
  const ctx = await requireManager();
  const { user, tenant } = ctx;
  const sale = await loadSale(ctx, String(form.get("saleId")), "annulation");
  let msg: string;
  try {
    const c = await cancelSale(tenant.id, user.id, sale.id, String(form.get("motif") ?? "").trim(), tenant.settings);
    msg = `Ticket N° ${sale.number} annulé par le ticket N° ${c.number}`;
    await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "annulation", message: msg });
  } catch (e) {
    redirect(`/app/ventes/modifier?action=annulation&ticket=${sale.number}&err=${encodeURIComponent((e as Error).message)}`);
  }
  back("annulation", sale.number, msg);
}

export async function rattacherClient(form: FormData) {
  const ctx = await requireUser();
  const { tenant } = ctx;
  const sale = await loadSale(ctx, String(form.get("saleId")), "client");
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
  const ctx = await requireManager();
  const { tenant } = ctx;
  const sale = await loadSale(ctx, String(form.get("saleId")), "vendeur");
  const userId = String(form.get("userId"));
  const u = await db.query.users.findFirst({ where: and(eq(schema.users.id, userId), eq(schema.users.tenantId, tenant.id)) });
  if (!u) throw new Error("Vendeur introuvable");
  await db.update(schema.sales).set({ userId }).where(eq(schema.sales.id, sale.id));
  back("vendeur", sale.number, `Vendeur changé : ${u.name}`);
}

export async function modifierLibres(form: FormData) {
  const ctx = await requireUser();
  const { tenant } = ctx;
  const sale = await loadSale(ctx, String(form.get("saleId")), "libres");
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
  const ctx = await requireManager();
  const { tenant } = ctx;
  const sale = await loadSale(ctx, String(form.get("saleId")), "reglement");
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
