"use server";
import { FUSEAU } from "@/lib/fuseau";

import { FUSEAU } from "@/lib/fuseau";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { messageDoublon, reglesDoublons, trouverDoublons } from "@/lib/doublons";
import { etablissementsFor, prochainCodeDepot, TYPES_DEPOT, type Depot, type Etablissement } from "@/lib/societe";

const PROFIL = ["legalForm", "name2", "address2", "address3", "country", "region", "email", "phone", "mobile", "website", "responsable", "type", "nif", "ape", "horaires", "openedOn", "notes", "stockVisible"];
const now = () => new Date().toLocaleString("fr-FR", { timeZone: FUSEAU, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Enregistre une fiche établissement et ses dépôts. */
export async function saveEtablissement(f: FormData): Promise<{ error: string } | void> {
  const { user, tenant } = await requireManager();
  const g = (k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);
  const { etablissements, depots } = etablissementsFor(tenant.settings);
  const ancien = g("ancienCode");
  const avant = etablissements.find((e) => e.code === ancien);
  const name = g("name", 60);
  if (!name) return { error: "Le nom de l'établissement est obligatoire" };
  let code = (g("code", 8) || avant?.code || "").toUpperCase();
  if (code && etablissements.some((e) => e !== avant && e.code === code)) return { error: `Le code ${code} existe déjà` };
  if (!code) code = "E" + String(Math.max(0, ...etablissements.map((e) => (/^E\d+$/.test(e.code) ? Number(e.code.slice(1)) : 0))) + 1).padStart(2, "0");
  const fiche: Etablissement = {
    ...avant, code, name,
    address: g("address1", 120), zip: g("zip", 10), city: g("city", 60), siret: g("siret", 20),
    profile: Object.fromEntries(PROFIL.map((k) => [k, g(k)]).filter(([, v]) => v)),
    closed: f.get("closed") === "on",
    ...(avant ? { updatedAt: now(), updatedBy: user.name } : { createdAt: now(), createdBy: user.name }),
  };
  const regles = reglesDoublons(tenant.settings);
  if (regles.actif && f.get("doublonOk") !== "1") {
    const d = trouverDoublons({ id: avant?.code, nom: name, email: fiche.profile?.email, tel: fiche.profile?.phone, tel2: fiche.profile?.mobile, siret: fiche.siret },
      etablissements.map((x) => ({ id: x.code, libelle: `${x.code} · ${x.name}`, nom: x.name, email: x.profile?.email, tel: x.profile?.phone, tel2: x.profile?.mobile, siret: x.siret })), regles);
    if (d.length) return { error: messageDoublon(d) };
  }
  // Dépôts de l'établissement (lignes vides ignorées).
  const dCodes = f.getAll("d_code").map((v) => String(v).trim().toUpperCase().slice(0, 8));
  const dNoms = f.getAll("d_name").map((v) => String(v).trim().slice(0, 60));
  const dTypes = f.getAll("d_type").map(String);
  const autres = depots.filter((d) => d.etablissement !== (avant?.code ?? code));
  const anciens = depots.filter((d) => d.etablissement === (avant?.code ?? code));
  // Ligne avec un nom sans code : code attribué d'office.
  const pris = [...depots];
  const siens: Depot[] = dNoms.map((n, i) => {
    if (!n) return null;
    const c = dCodes[i] || prochainCodeDepot(pris);
    const a = anciens.find((d) => d.code === c);
    const d: Depot = { ...a, code: c, name: n, etablissement: code, type: TYPES_DEPOT.includes(dTypes[i]) ? dTypes[i] : a?.type ?? "Magasin" };
    pris.push(d);
    return d;
  }).filter((d): d is Depot => d !== null && Boolean(d.code));
  // GYL 10 déc. : tout établissement a au moins son dépôt magasin, créé automatiquement.
  if (!siens.length) siens.push({ code: prochainCodeDepot([...depots, ...pris]), name: `Magasin ${name}`.slice(0, 60), etablissement: code, type: "Magasin" });
  const vus = new Set(autres.map((d) => d.code));
  for (const d of siens) { if (vus.has(d.code)) return { error: `Le dépôt ${d.code} existe déjà dans un autre établissement` }; vus.add(d.code); }
  const s = structuredClone(tenant.settings);
  s.company ??= {};
  s.company.etablissements = avant ? etablissements.map((e) => (e === avant ? fiche : e)) : [...etablissements, fiche];
  s.company.depots = [...autres, ...siens];
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Établissement ${code} « ${name} » ${avant ? "modifié" : "créé"}` });
  revalidatePath("/app", "layout");
  redirect(`/app/data/etablissements/fiche?code=${encodeURIComponent(code)}&ok=${encodeURIComponent("Fiche enregistrée")}`);
}
