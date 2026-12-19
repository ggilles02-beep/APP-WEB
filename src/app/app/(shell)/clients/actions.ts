"use server";

import { etabTravail } from "@/lib/transferts-demande";
import { lirePreference } from "@/app/app/preferences-actions";
import { codeAuxFinal, codeClientPris, confClient, prochainsCodesClients } from "@/lib/codes";
import { comptesFor } from "@/lib/societe";
import { revalidatePath } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager, requireUser } from "@/lib/auth";
import { readCustomFields } from "@/lib/custom-fields";
import { DEFAULT_LOYALTY } from "@/lib/metiers";
import { formatClient, soc, socStr } from "@/lib/societe";
import { fusionnerClients } from "@/lib/fusion-clients";
import { messageDoublon, reglesDoublons, trouverDoublons } from "@/lib/doublons";

const PROFILE_KEYS = [
  "civilite", "lastName", "firstName", "birthDate", "legalForm", "name2", "address1", "address2", "address3", "zip", "city", "country",
  "region", "website", "etablissement", "edi", "mobile", "fax", "nationality", "language", "salesRep", "zone", "origin", "sector",
  "siret", "nif", "openedOn",
] as const;

export async function saveCustomer(form: FormData) {
  const { user, tenant } = await requireUser();
  const s = tenant.settings;
  const id = String(form.get("id") ?? "");
  const get = (k: string) => String(form.get(k) ?? "").trim();
  const consent = form.get("marketingConsent") === "on";
  const kind = get("kind") === "entreprise" ? "entreprise" : "particulier";
  const profile: Record<string, string> = {};
  for (const k of PROFILE_KEYS) {
    const v = get(k).slice(0, 200);
    if (v) profile[k] = v;
  }
  // Nom affiché partout (listes, caisse, tickets) : raison sociale, ou « NOM Prénom ».
  const fmt = formatClient(s, { name: kind === "entreprise" ? get("companyName") : profile.lastName ?? "", email: get("email") || null, phone: get("phone") || null });
  if (kind === "particulier") {
    if (fmt.name) profile.lastName = fmt.name;
    delete profile.legalForm; delete profile.name2; delete profile.edi; delete profile.fax; delete profile.siret; delete profile.nif;
  } else {
    delete profile.civilite; delete profile.lastName; delete profile.firstName; delete profile.birthDate;
  }
  const display = kind === "entreprise" ? fmt.name : [fmt.name, profile.firstName].filter(Boolean).join(" ");
  const values = {
    name: display || "Client",
    email: fmt.email,
    phone: fmt.phone,
    kind,
    profile,
    closed: form.get("closed") === "on",
    notes: get("notes") || null,
    status: form.get("status") === "prospect" ? "prospect" : "client",
    loyaltyCard: get("loyaltyCard") || null,
    attributes: readCustomFields(s.customerFields, form),
    marketingConsent: consent,
    updatedAt: new Date(),
    updatedBy: user.name,
  };
  // Gestion des doublons (Paramètres › Société) : prévenir avant d'enregistrer, un second envoi confirme.
  const regles = reglesDoublons(s);
  if (regles.actif && form.get("doublonOk") !== "1") {
    const T = schema.customers;
    const autres = await db.select({ id: T.id, name: T.name, code: T.code, email: T.email, phone: T.phone, profile: T.profile, status: T.status })
      .from(T).where(and(eq(T.tenantId, tenant.id), eq(T.type, "client"), sql`${T.anonymizedAt} is null`));
    const d = trouverDoublons({ id: id || undefined, nom: values.name, email: values.email, tel: values.phone, tel2: profile.mobile, siret: profile.siret },
      autres.map((x) => ({ id: x.id, libelle: `${x.code ? x.code + " · " : ""}${x.name}${x.status === "prospect" ? " (prospect)" : ""}`, nom: x.name, email: x.email, tel: x.phone, tel2: x.profile.mobile, siret: x.profile.siret })), regles);
    if (d.length) throw new Error(messageDoublon(d));
  }
  // Code client : automatique (préfixe + compteur) ou saisi, selon Paramètres société > Clients.
  const auto = confClient(s).auto;
  const nextCode = async () => (await prochainsCodesClients(tenant.id, s))[0];
  const typed = get("code").slice(0, 20);
  if (!auto) {
    if (!typed && !id) throw new Error("Le code client est obligatoire (mode manuel)");
    const who = typed ? await codeClientPris(tenant.id, typed, id || undefined) : null;
    if (who) throw new Error(`Le code client ${typed} est déjà utilisé par « ${who} »`);
  }
  let customerId = id;
  if (id) {
    const before = await db.query.customers.findFirst({
      where: and(eq(schema.customers.id, id), eq(schema.customers.tenantId, tenant.id)),
    });
    if (!before) throw new Error("Client introuvable");
    // L'établissement de création n'est pas dans le formulaire : on le conserve.
    const etabCrea = (before.profile as Record<string, unknown> | null)?.etablissement;
    if (etabCrea) (values.profile as Record<string, unknown>).etablissement = etabCrea;
    const code = before.code || (auto ? await nextCode() : typed || null);
    const codeF = auto ? code : typed || before.code;
    const auxAvant = String((before.profile as Record<string, unknown> | null)?.codeAux ?? "");
    const saisiAux = get("codeAux");
    const rAux = comptesFor(s).auxAuto && auxAvant ? { aux: auxAvant } : await codeAuxFinal(tenant.id, s, "client", codeF, saisiAux || (comptesFor(s).auxAuto ? "" : auxAvant), id);
    if (rAux.error) throw new Error(rAux.error);
    if (rAux.aux) (values.profile as Record<string, unknown>).codeAux = rAux.aux;
    await db
      .update(schema.customers)
      .set({ ...values, code: codeF, marketingConsentAt: consent && !before.marketingConsent ? new Date() : consent ? before.marketingConsentAt : null })
      .where(eq(schema.customers.id, id));
  } else {
    // Établissement de création (établissement de travail de l'utilisateur), enregistré une fois pour toutes.
    (values.profile as Record<string, unknown>).etablissement = etabTravail(s, (await lirePreference("etablissement")) as string | null);
    const codeN = auto ? await nextCode() : typed || null;
    const rAuxN = await codeAuxFinal(tenant.id, s, "client", codeN, get("codeAux"));
    if (rAuxN.error) throw new Error(rAuxN.error);
    if (rAuxN.aux) (values.profile as Record<string, unknown>).codeAux = rAuxN.aux;
    const [c] = await db
      .insert(schema.customers)
      .values({ ...values, tenantId: tenant.id, code: codeN, createdBy: user.name, updatedAt: null, updatedBy: null, marketingConsentAt: consent ? new Date() : null })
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
      profile: {},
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

/** Pour la fiche client : renvoie le message d'erreur (code en double…) au lieu d'une page d'erreur. */
export async function saveCustomerForm(form: FormData): Promise<{ error: string } | void> {
  try {
    await saveCustomer(form);
  } catch (e) {
    unstable_rethrow(e);
    return { error: e instanceof Error ? e.message : "Enregistrement impossible" };
  }
}

/** Fusion de deux clients (GYL 11 déc.) : tout passe sur le client gardé, l'autre fiche est supprimée. */
export async function fusionnerClientsAction(form: FormData) {
  const { user, tenant } = await requireManager();
  const a = String(form.get("garder") ?? ""), b = String(form.get("supprimer") ?? "");
  const retour = `/app/clients/fusion?a=${a}&b=${b}`;
  if (form.get("confirme") !== "on") redirect(`${retour}&err=${encodeURIComponent("Coche la confirmation avant de fusionner.")}`);
  let r: Awaited<ReturnType<typeof fusionnerClients>>;
  try { r = await fusionnerClients(tenant, user, a, b); } catch (e) { redirect(`${retour}&err=${encodeURIComponent(e instanceof Error ? e.message : "Fusion impossible")}`); }
  revalidatePath("/app", "layout");
  redirect(`/app/clients/fusion?a=${r.garde.id}&ok=${encodeURIComponent(`« ${r.supprime.name} » fusionné dans « ${r.garde.name} » : ${r.detail} transférés.`)}`);
}
