"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { fournisseursFor, type Fournisseur } from "@/lib/societe";

const PROFIL = [
  "legalForm", "name2", "address1", "address2", "address3", "zip", "city", "country", "region", "website", "etablissement", "edi",
  "contactFonction", "mobile", "fax", "language", "acheteur", "secteur", "siret", "nif", "numeroClient",
  "delaiPaiement", "modeReglement", "franco", "minimumCommande", "remise", "devise", "iban", "bic", "openedOn",
];
const now = () => new Date().toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Enregistre une fiche fournisseur (création ou modification). Le nom sert de lien avec les articles et les commandes. */
export async function saveFournisseur(f: FormData): Promise<{ error: string } | void> {
  const { user, tenant } = await requireManager();
  const g = (k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);
  const ancien = g("ancienCode");
  const all = fournisseursFor(tenant.settings);
  const avant = all.find((x) => x.code === ancien);
  const name = g("name", 80);
  if (!name) return { error: "La raison sociale est obligatoire" };
  const email = g("email", 120).toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "E-mail incorrect" };
  if (all.some((x) => x !== avant && x.name.toLowerCase() === name.toLowerCase())) return { error: `Un fournisseur s'appelle déjà « ${name} »` };
  let code = (g("code", 12) || avant?.code || "").toUpperCase();
  if (code && all.some((x) => x !== avant && x.code === code)) return { error: `Le code fournisseur ${code} existe déjà` };
  if (!code) code = "F" + String(Math.max(0, ...all.map((x) => (/^F\d+$/.test(x.code) ? Number(x.code.slice(1)) : 0))) + 1).padStart(4, "0");
  const delai = g("delai");
  const fiche: Fournisseur = {
    ...avant,
    code, name, email,
    contact: g("contact", 80), phone: g("phone", 30),
    delai: delai && Number.isFinite(Number(delai)) ? Math.max(0, Math.round(Number(delai))) : null,
    profile: Object.fromEntries(PROFIL.map((k) => [k, g(k)]).filter(([, v]) => v)),
    closed: f.get("closed") === "on",
    marketing: f.get("marketing") === "on",
    ...(avant ? { updatedAt: now(), updatedBy: user.name } : { createdAt: now(), createdBy: user.name }),
  };
  const s = structuredClone(tenant.settings);
  s.company ??= {};
  s.company.fournisseurs = (avant ? all.map((x) => (x === avant ? fiche : x)) : [...all, fiche]).slice(0, 1000);
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  // Renommage : les articles suivent (fournisseur principal).
  if (avant && avant.name !== name) {
    await db.update(schema.products)
      .set({ profile: sql`jsonb_set(${schema.products.profile}, '{fournisseur}', to_jsonb(${name}::text))` })
      .where(and(eq(schema.products.tenantId, tenant.id), sql`${schema.products.profile}->>'fournisseur' = ${avant.name}`));
  }
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Fournisseur ${code} « ${name} » ${avant ? "modifié" : "créé"}` });
  revalidatePath("/app", "layout");
  const choix = f.get("choix") === "1" ? "&choix=1" : "";
  redirect(`/app/data/fournisseurs/fiche?code=${encodeURIComponent(code)}${choix}&ok=${encodeURIComponent("Fiche enregistrée")}`);
}
