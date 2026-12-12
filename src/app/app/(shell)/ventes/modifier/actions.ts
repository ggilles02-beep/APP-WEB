"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { TenantSettings } from "@/lib/metiers";
import { db, schema } from "@/db";
import { requireManager, requireUser } from "@/lib/auth";
import { cancelSale } from "@/lib/sales";
import { freeFields } from "@/lib/navigation";
import { socStr } from "@/lib/societe";
import { droitsDe } from "@/lib/droits";
import { logEvent } from "@/lib/events";
import { flag } from "@/lib/articles";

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
  // Fidélité (confort de l'audit) : les points du ticket suivent le client — retirés à l'ancien, donnés au nouveau.
  let points = 0;
  if (customerId !== sale.customerId && !sale.cancelsSaleId) {
    const ancien = Number(sale.extra.points ?? 0);
    if (ancien > 0 && sale.customerId) await db.update(schema.customers).set({ loyaltyPoints: sql`greatest(0, ${schema.customers.loyaltyPoints} - ${ancien})` }).where(eq(schema.customers.id, sale.customerId));
    const reglages = tenant.settings.loyalty;
    if (customerId && reglages?.enabled) {
      const lignes = await db.query.saleLines.findMany({ where: eq(schema.saleLines.saleId, sale.id) });
      const prods = await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenant.id), inArray(schema.products.id, lignes.map((l) => l.productId).filter((x): x is string => !!x))), columns: { id: true, profile: true } });
      const fid = new Set(prods.filter((p) => flag(p.profile, "fidelite")).map((p) => p.id));
      const base = lignes.filter((l) => l.productId && fid.has(l.productId)).reduce((x, l) => x + l.totalCents, 0);
      points = Math.max(0, Math.floor((base / 100) * reglages.pointsPerEuro));
      if (points > 0) await db.update(schema.customers).set({ loyaltyPoints: sql`${schema.customers.loyaltyPoints} + ${points}` }).where(eq(schema.customers.id, customerId));
    }
  }
  const extra = { ...sale.extra };
  if (points > 0) extra.points = String(points); else delete extra.points;
  await db.update(schema.sales).set({ customerId, extra }).where(eq(schema.sales.id, sale.id));
  await logEvent({ tenantId: tenant.id, userId: ctx.user.id, userName: ctx.user.name, type: "correction", message: `Ticket N° ${sale.number} : client ${sale.customerId ? "changé" : "rattaché"}${customerId ? "" : " (retiré)"}${points ? `, ${points} point(s) de fidélité` : ""}` });
  back("client", sale.number, "Client enregistré");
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

export async function modifierReglement(form: FormData) {
  const ctx = await requireManager();
  const { tenant, user } = ctx;
  const sale = await loadSale(ctx, String(form.get("saleId")), "reglement");
  const jour = sale.dayId ? await db.query.days.findFirst({ where: eq(schema.days.id, sale.dayId) }) : undefined;
  if (sale.closureId || (jour && jour.status !== "open")) {
    redirect(`/app/ventes/modifier?action=reglement&ticket=${sale.number}&err=${encodeURIComponent("Journée déjà fermée : règlement non modifiable")}`);
  }
  const method = String(form.get("method"));
  if (!tenant.settings.paymentMethods.includes(method)) throw new Error("Moyen de paiement non autorisé");
  const paymentId = String(form.get("paymentId"));
  const avant = await db.query.payments.findFirst({ where: and(eq(schema.payments.id, paymentId), eq(schema.payments.saleId, sale.id)) });
  if (!avant) throw new Error("Règlement introuvable");
  await db.update(schema.payments).set({ method }).where(and(eq(schema.payments.id, paymentId), eq(schema.payments.saleId, sale.id)));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "correction", message: `Ticket N° ${sale.number} : règlement ${avant.method} → ${method} (${(avant.amountCents / 100).toFixed(2)} €)` });
  back("reglement", sale.number, "Règlement modifié");
}
