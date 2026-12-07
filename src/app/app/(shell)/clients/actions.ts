"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager, requireUser } from "@/lib/auth";
import { readCustomFields } from "@/lib/custom-fields";
import { DEFAULT_LOYALTY } from "@/lib/metiers";
import { formatClient } from "@/lib/societe";

export async function saveCustomer(form: FormData) {
  const { tenant } = await requireUser();
  const id = String(form.get("id") ?? "");
  const consent = form.get("marketingConsent") === "on";
  const values = {
    ...formatClient(tenant.settings, {
      name: String(form.get("name") ?? "").trim() || "Client",
      email: String(form.get("email") ?? "").trim() || null,
      phone: String(form.get("phone") ?? "").trim() || null,
    }),
    notes: String(form.get("notes") ?? "").trim() || null,
    status: form.get("status") === "prospect" ? "prospect" : "client",
    loyaltyCard: String(form.get("loyaltyCard") ?? "").trim() || null,
    attributes: readCustomFields(tenant.settings.customerFields, form),
    marketingConsent: consent,
  };
  let customerId = id;
  if (id) {
    const before = await db.query.customers.findFirst({
      where: and(eq(schema.customers.id, id), eq(schema.customers.tenantId, tenant.id)),
    });
    if (!before) throw new Error("Client introuvable");
    await db
      .update(schema.customers)
      .set({ ...values, marketingConsentAt: consent && !before.marketingConsent ? new Date() : consent ? before.marketingConsentAt : null })
      .where(eq(schema.customers.id, id));
  } else {
    const [c] = await db
      .insert(schema.customers)
      .values({ ...values, tenantId: tenant.id, marketingConsentAt: consent ? new Date() : null })
      .returning();
    customerId = c.id;
  }
  revalidatePath("/app/clients", "layout");
  redirect(`/app/clients/fiche?id=${customerId}&ok=${encodeURIComponent("Fiche enregistrée")}`);
}

/** Utilise des points fidélité : génère un bon à appliquer en remise à la caisse. */
export async function utiliserRecompense(form: FormData) {
  const { tenant } = await requireUser();
  const id = String(form.get("id"));
  const l = { ...DEFAULT_LOYALTY, ...tenant.settings.loyalty };
  const [c] = await db
    .update(schema.customers)
    .set({ loyaltyPoints: sql`${schema.customers.loyaltyPoints} - ${l.threshold}` })
    .where(and(eq(schema.customers.id, id), eq(schema.customers.tenantId, tenant.id), sql`${schema.customers.loyaltyPoints} >= ${l.threshold}`))
    .returning();
  const msg = c
    ? `Récompense utilisée : appliquer une remise de ${(l.rewardCents / 100).toFixed(2).replace(".", ",")} € sur le prochain ticket`
    : "Points insuffisants";
  redirect(`/app/clients/fiche?id=${id}&${c ? "ok" : "err"}=${encodeURIComponent(msg)}`);
}

/**
 * RGPD — droit à l'effacement : les données personnelles sont supprimées, mais les tickets
 * sont conservés (obligation comptable), rattachés à un client anonyme.
 */
export async function anonymizeCustomer(form: FormData) {
  const { tenant } = await requireManager();
  const id = String(form.get("id"));
  await db
    .update(schema.customers)
    .set({
      name: "Client anonymisé",
      email: null,
      phone: null,
      notes: null,
      loyaltyCard: null,
      attributes: {},
      marketingConsent: false,
      marketingConsentAt: null,
      anonymizedAt: new Date(),
    })
    .where(and(eq(schema.customers.id, id), eq(schema.customers.tenantId, tenant.id)));
  revalidatePath("/app/clients", "layout");
  redirect(`/app/clients/fiche?id=${id}&ok=${encodeURIComponent("Données personnelles effacées (les tickets sont conservés)")}`);
}

export async function saveLoyalty(form: FormData) {
  const { tenant } = await requireManager();
  const num = (k: string, d: number) => {
    const n = Number(String(form.get(k) ?? "").replace(",", "."));
    return Number.isFinite(n) && n >= 0 ? n : d;
  };
  const loyalty = {
    enabled: form.get("enabled") === "on",
    pointsPerEuro: num("pointsPerEuro", 1),
    threshold: Math.max(1, Math.round(num("threshold", 100))),
    rewardCents: Math.round(num("reward", 5) * 100),
  };
  await db.update(schema.tenants).set({ settings: { ...tenant.settings, loyalty } }).where(eq(schema.tenants.id, tenant.id));
  revalidatePath("/app", "layout");
  redirect("/app/clients/fidelite?ok=1");
}
