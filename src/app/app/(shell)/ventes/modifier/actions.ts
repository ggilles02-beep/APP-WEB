"use server";
import { FUSEAU } from "@/lib/fuseau";

import { FUSEAU } from "@/lib/fuseau";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import type { TenantSettings } from "@/lib/metiers";
import { db, schema } from "@/db";
import { requireManager, requireUser } from "@/lib/auth";
import { cancelSale } from "@/lib/sales";
import { remplacerTicket } from "@/lib/remplacement";
import { freeFields } from "@/lib/navigation";
import { socStr } from "@/lib/societe";
import { droitsDe } from "@/lib/droits";
import { logEvent } from "@/lib/events";

// Ces modifications ne touchent ni aux montants ni aux articles (données fiscales inaltérables) :
// seuls le client, le vendeur, les champs libres et le moyen de paiement (avant clôture) sont modifiables.

type Ctx = { user: { id: string; name: string; role: string }; tenant: { id: string; settings: TenantSettings; metier: string } };
async function loadSale({ user, tenant }: Ctx, id: string, action: string) {
  const sale = await db.query.sales.findFirst({ where: and(eq(schema.sales.id, id), eq(schema.sales.tenantId, tenant.id)) });
  if (!sale) throw new Error("Ticket introuvable");
  const fail = (msg: string) => redirect(`/app/ventes/modifier?action=${action}&ticket=${sale.number}&err=${encodeURIComponent(msg)}`);
  if (!droitsDe(user, tenant.settings, tenant.metier).action(action === "annulation" ? "annulation" : "corrections")) fail("Tu n'as pas le droit de corriger un ticket (voir Administration > Droits et autorisations)");
  // Date de verrouillage (Paramètres société > Dates et exercice) : plus aucune correction avant.
  const lock = socStr(tenant.settings, "dates", "verrouillage");
  const day = sale.createdAt.toLocaleDateString("fr-CA", { timeZone: FUSEAU });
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

/** Le client fait partie de l'empreinte du ticket : le changer = annulation puis nouveau ticket (le ticket d'origine n'est jamais modifié). */
export async function rattacherClient(form: FormData) {
  const ctx = await requireUser();
  const { tenant, user } = ctx;
  const sale = await loadSale(ctx, String(form.get("saleId")), "client");
  const customerId = String(form.get("customerId") ?? "") || null;
  let msg: string, numero = sale.number;
  try {
    const r = await remplacerTicket({ tenantId: tenant.id, userId: user.id, userName: user.name, saleId: sale.id, settings: tenant.settings, motif: "changement de client", customerId });
    msg = `Ticket N° ${sale.number} annulé par le ticket N° ${r.annulation.number}, remplacé par le ticket N° ${r.sale.number}`;
    numero = r.sale.number;
  } catch (e) {
    redirect(`/app/ventes/modifier?action=client&ticket=${sale.number}&err=${encodeURIComponent((e as Error).message)}`);
  }
  back("client", numero, msg);
}

export async function changerVendeur(form: FormData) {
  const ctx = await requireManager();
  const { tenant } = ctx;
  const sale = await loadSale(ctx, String(form.get("saleId")), "vendeur");
  const userId = String(form.get("userId"));
  const u = await db.query.users.findFirst({ where: and(eq(schema.users.id, userId), eq(schema.users.tenantId, tenant.id)) });
  if (!u) throw new Error("Vendeur introuvable");
  const ancien = sale.userId ? await db.query.users.findFirst({ where: eq(schema.users.id, sale.userId) }) : null;
  await db.update(schema.sales).set({ userId }).where(eq(schema.sales.id, sale.id));
  await logEvent({ tenantId: tenant.id, userId: ctx.user.id, userName: ctx.user.name, type: "correction", message: `Ticket N° ${sale.number} : vendeur ${ancien?.name ?? "?"} → ${u.name}` });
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
  await logEvent({ tenantId: tenant.id, userId: ctx.user.id, userName: ctx.user.name, type: "correction", message: `Ticket N° ${sale.number} : informations libres modifiées` });
  back("libres", sale.number, "Informations enregistrées");
}

/** Les règlements font partie de l'empreinte du ticket : les corriger = annulation puis nouveau ticket, même après la clôture de la journée d'origine. */
export async function modifierReglement(form: FormData) {
  const ctx = await requireManager();
  const { tenant, user } = ctx;
  const sale = await loadSale(ctx, String(form.get("saleId")), "reglement");
  const reglements = [...form.keys()].filter((k) => k.startsWith("m_")).map((k) => ({ id: k.slice(2), method: String(form.get(k)) }));
  let msg: string, numero = sale.number;
  try {
    const r = await remplacerTicket({ tenantId: tenant.id, userId: user.id, userName: user.name, saleId: sale.id, settings: tenant.settings, motif: "correction de règlement", reglements });
    msg = `Ticket N° ${sale.number} annulé par le ticket N° ${r.annulation.number}, remplacé par le ticket N° ${r.sale.number}`;
    numero = r.sale.number;
  } catch (e) {
    redirect(`/app/ventes/modifier?action=reglement&ticket=${sale.number}&err=${encodeURIComponent((e as Error).message)}`);
  }
  back("reglement", numero, msg);
}
