"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, or } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { lireConditions, lireGenerales, lireGroupes, type Condition, type GroupeClients } from "@/lib/conditions";
import type { TenantSettings } from "@/lib/metiers";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const num = (v: string) => Number(v.replace(",", ".").replace(/\s/g, ""));
const pct = (v: string) => { const x = num(v); return Number.isFinite(x) ? Math.max(0, Math.min(100, Math.round(x * 100) / 100)) : 0; };
const cents = (v: string) => { const x = num(v); return v && Number.isFinite(x) && x >= 0 ? Math.round(x * 100) : undefined; };
const jour = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
const B = "/app/parametres/conditions";

async function maj(fn: (s: TenantSettings) => string | void, retour: string, message: string) {
  const { user, tenant } = await requireManager();
  const s = structuredClone(tenant.settings);
  s.company ??= {};
  const err = fn(s);
  if (err) redirect(`${retour}${retour.includes("?") ? "&" : "?"}err=${encodeURIComponent(err)}`);
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message });
  revalidatePath("/app", "layout");
  redirect(`${retour}${retour.includes("?") ? "&" : "?"}ok=1`);
}

/** Paliers saisis « 10:5 ; 50:10 » (quantité : remise %). */
function lirePaliers(v: string) {
  return v.split(/[;\n]+/).map((x) => x.split(/[:=]/)).filter((x) => x.length === 2).map(([q, r]) => ({ qte: num(q), remisePct: pct(r) })).filter((p) => p.qte > 0 && p.remisePct > 0).sort((a, b) => a.qte - b.qte);
}

export async function enregistrerCondition(f: FormData) {
  const { tenant } = await requireManager();
  const id = str(f, "id") || randomUUID();
  const sens = str(f, "sens") === "achat" ? "achat" : "vente";
  const tiersType = (["tous", "tiers", "groupe"].includes(str(f, "tiersType")) ? str(f, "tiersType") : "tous") as Condition["tiers"]["type"];
  const cibleType = (["tous", "categorie", "famille", "article"].includes(str(f, "cibleType")) ? str(f, "cibleType") : "tous") as Condition["cible"]["type"];
  const calcul = (["remise", "prix", "paliers"].includes(str(f, "calcul")) ? str(f, "calcul") : "remise") as Condition["calcul"];
  let cibleValeur = cibleType === "categorie" ? str(f, "categorie") : cibleType === "famille" ? str(f, "famille") : cibleType === "article" ? str(f, "article") : "";
  if (cibleType === "article" && cibleValeur) {
    // Article saisi par sa référence (ou son code-barres) : on garde son identifiant.
    const P = schema.products;
    const p = await db.query.products.findFirst({ where: and(eq(P.tenantId, tenant.id), or(eq(P.sku, cibleValeur), eq(P.id, /^[0-9a-f-]{36}$/.test(cibleValeur) ? cibleValeur : "00000000-0000-0000-0000-000000000000"))) });
    cibleValeur = p?.id ?? "";
  }
  const tiersId = tiersType === "tiers" ? str(f, sens === "vente" ? "client" : "fournisseur") : tiersType === "groupe" ? str(f, "groupe") : "";
  const c: Condition = {
    id, libelle: str(f, "libelle").slice(0, 60), sens,
    tiers: { type: tiersType, ...(tiersId ? { id: tiersId } : {}) },
    cible: { type: cibleType, ...(cibleValeur ? { valeur: cibleValeur } : {}) },
    calcul,
    ...(calcul === "remise" ? { remisePct: pct(str(f, "remisePct")) } : {}),
    ...(calcul === "prix" ? { prixCents: cents(str(f, "prix")) } : {}),
    ...(calcul === "paliers" ? { paliers: lirePaliers(str(f, "paliers")) } : {}),
    debut: jour(str(f, "debut")), fin: jour(str(f, "fin")),
    cumul: str(f, "cumul") === "exclusive" ? "exclusive" : "cascade",
    priorite: Math.round(num(str(f, "priorite")) || 0),
    actif: f.get("actif") === "on",
  };
  await maj((s) => {
    if (!c.libelle) return "Libellé obligatoire.";
    if (c.tiers.type !== "tous" && !c.tiers.id) return "Choisis le tiers ou le groupe.";
    if (c.cible.type !== "tous" && !c.cible.valeur) return c.cible.type === "article" ? "Article introuvable (référence)." : "Choisis la catégorie ou la famille.";
    if (c.calcul === "remise" && !c.remisePct) return "Remise à renseigner.";
    if (c.calcul === "prix" && c.prixCents == null) return "Prix net à renseigner.";
    if (c.calcul === "paliers" && !c.paliers?.length) return "Paliers à renseigner (ex. 10:5 ; 50:10).";
    if (c.debut && c.fin && c.fin < c.debut) return "La fin est avant le début.";
    const liste = lireConditions(s);
    s.company!.conditions = liste.some((x) => x.id === id) ? liste.map((x) => (x.id === id ? c : x)) : [...liste, c];
  }, `${B}?sens=${sens}`, `Condition commerciale enregistrée : ${c.libelle}`);
}

export async function supprimerCondition(f: FormData) {
  const id = str(f, "id");
  await maj((s) => { s.company!.conditions = lireConditions(s).filter((x) => x.id !== id); }, `${B}?sens=${str(f, "sens") || "vente"}`, "Condition commerciale supprimée");
}

export async function enregistrerGroupe(f: FormData) {
  const code = str(f, "code").slice(0, 20).toUpperCase().replace(/\s+/g, "_");
  const g: GroupeClients = { code, label: str(f, "label").slice(0, 40) || code, membres: f.getAll("membres").map(String).filter(Boolean) };
  await maj((s) => {
    if (!code) return "Code du groupe obligatoire.";
    const l = lireGroupes(s);
    s.company!.groupesClients = l.some((x) => x.code === code) ? l.map((x) => (x.code === code ? g : x)) : [...l, g];
  }, `${B}?vue=groupes`, `Groupe de clients enregistré : ${g.label}`);
}

export async function supprimerGroupe(f: FormData) {
  const code = str(f, "code");
  await maj((s) => {
    if (lireConditions(s).some((c) => c.tiers.type === "groupe" && c.tiers.id === code)) return "Groupe utilisé par une condition.";
    s.company!.groupesClients = lireGroupes(s).filter((x) => x.code !== code);
  }, `${B}?vue=groupes`, `Groupe de clients supprimé : ${code}`);
}

export async function enregistrerGenerales(f: FormData) {
  const tiers = str(f, "tiers");
  await maj((s) => {
    if (!tiers) return "Choisis le client ou le fournisseur.";
    const g = { escomptePct: pct(str(f, "escompte")) || undefined, francoCents: cents(str(f, "franco")), reglement: str(f, "reglement").slice(0, 60) || undefined, encoursCents: cents(str(f, "encours")) };
    const all = { ...lireGenerales(s) };
    if (!g.escomptePct && !g.francoCents && !g.reglement && !g.encoursCents) delete all[tiers]; else all[tiers] = g;
    s.company!.conditionsTiers = all;
  }, `${B}?vue=generales`, "Conditions générales d'un tiers enregistrées");
}
