"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { type Fournisseur } from "@/lib/societe";
import { messageDoublon, reglesDoublons, trouverDoublons } from "@/lib/doublons";
import { enregistrerFournisseur, fournisseursDe } from "@/lib/tiers";
import { codeAuxFinal, confFournisseur, prochainsCodesFournisseurs } from "@/lib/codes";
import { comptesFor } from "@/lib/societe";

const PROFIL = [
  "legalForm", "name2", "address1", "address2", "address3", "zip", "city", "country", "region", "website", "etablissement", "edi",
  "contactFonction", "mobile", "fax", "language", "acheteur", "secteur", "siret", "nif", "numeroClient",
  "delaiPaiement", "modeReglement", "franco", "minimumCommande", "remise", "devise", "iban", "bic", "openedOn",
];

/** Enregistre une fiche fournisseur (création ou modification). Le nom sert de lien avec les articles et les commandes. */
export async function saveFournisseur(f: FormData): Promise<{ error: string } | void> {
  const { user, tenant } = await requireManager();
  const g = (k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);
  const ancien = g("ancienCode");
  const all = await fournisseursDe(tenant.id);
  const avant = all.find((x) => x.code === ancien);
  const name = g("name", 80);
  if (!name) return { error: "La raison sociale est obligatoire" };
  const email = g("email", 120).toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "E-mail incorrect" };
  if (all.some((x) => x !== avant && x.name.toLowerCase() === name.toLowerCase())) return { error: `Un fournisseur s'appelle déjà « ${name} »` };
  // Code : automatique (préfixe + compteur, jamais vide) ou saisi à la main, selon Clients et fournisseurs.
  const conf = confFournisseur(tenant.settings);
  let code = avant?.code ?? "";
  if (conf.auto) { if (!code) code = (await prochainsCodesFournisseurs(tenant.id, tenant.settings))[0]; }
  else {
    code = (g("code", 12) || avant?.code || "").toUpperCase();
    if (!code) return { error: "Le code fournisseur est obligatoire (mode manuel)" };
  }
  if (all.some((x) => x !== avant && x.code === code)) return { error: `Le code fournisseur ${code} existe déjà` };
  const delai = g("delai");
  const fiche: Fournisseur & { id?: string } = {
    ...avant,
    code, name, email,
    contact: g("contact", 80), phone: g("phone", 30),
    delai: delai && Number.isFinite(Number(delai)) ? Math.max(0, Math.round(Number(delai))) : null,
    profile: Object.fromEntries(PROFIL.map((k) => [k, g(k)]).filter(([, v]) => v)),
    closed: f.get("closed") === "on",
    marketing: f.get("marketing") === "on",
  };
  // Code auxiliaire (comptabilité) : généré à partir du code, ou saisi en mode manuel ; conservé s'il existe déjà.
  const auxAvant = avant?.profile?.codeAux ?? "";
  const rAux = comptesFor(tenant.settings).auxAuto && auxAvant ? { aux: auxAvant } : await codeAuxFinal(tenant.id, tenant.settings, "fournisseur", code, g("codeAux", 15) || (comptesFor(tenant.settings).auxAuto ? "" : auxAvant), avant?.id);
  if (rAux.error) return { error: rAux.error };
  if (rAux.aux) fiche.profile = { ...fiche.profile, codeAux: rAux.aux };
  const regles = reglesDoublons(tenant.settings);
  if (regles.actif && f.get("doublonOk") !== "1") {
    const d = trouverDoublons({ id: avant?.code, nom: name, email, tel: fiche.phone, tel2: fiche.profile?.mobile, siret: fiche.profile?.siret },
      all.map((x) => ({ id: x.code, libelle: `${x.code} · ${x.name}`, nom: x.name, email: x.email, tel: x.phone, tel2: x.profile?.mobile, siret: x.profile?.siret })), regles);
    if (d.length) return { error: messageDoublon(d) };
  }
  // GYL 10 déc. : les fournisseurs sont dans la table tiers (type fournisseur).
  await enregistrerFournisseur(tenant.id, fiche, user.name);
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
