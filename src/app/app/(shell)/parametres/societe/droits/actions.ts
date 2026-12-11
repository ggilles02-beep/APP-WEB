"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { ACTIONS, NIVEAUX, profilsFor, type Niveau, type Profil } from "@/lib/droits";
import type { TenantSettings } from "@/lib/metiers";

const BASE = "/app/parametres/societe/droits";
const NIV = new Set(NIVEAUX.map((n) => n.key));

/** La gestion des droits est réservée au gérant (un profil ne peut pas s'accorder plus de droits). */
async function gerant() {
  const ctx = await requireUser();
  if (ctx.user.role !== "gerant") redirect("/app?refus=1");
  return ctx;
}

async function enregistrer(mutate: (s: TenantSettings, profils: Profil[]) => Profil[] | void, msg: string, retour: string | (() => string)) {
  const { user, tenant } = await gerant();
  const s = structuredClone(tenant.settings);
  s.company ??= {};
  const profils = profilsFor(s).filter((p) => p.code !== "GERANT").map((p) => structuredClone(p));
  const res = mutate(s, profils) ?? profils;
  s.company.profils = res;
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "equipe", message: msg });
  revalidatePath("/app", "layout");
  redirect(typeof retour === "string" ? retour : retour());
}

export async function enregistrerProfil(f: FormData) {
  const code = String(f.get("code") ?? "");
  const label = String(f.get("label") ?? "").trim();
  await enregistrer((_s, profils) => {
    const p = profils.find((x) => x.code === code);
    if (!p) return;
    if (label) p.label = label.slice(0, 60);
    p.modules = {};
    p.rubriques = {};
    for (const [k, v] of f.entries()) {
      const val = String(v) as Niveau;
      if (k.startsWith("m:") && NIV.has(val)) p.modules[k.slice(2)] = val;
    }
    // Rubriques : on ne garde que les écarts avec le niveau du module.
    for (const [k, v] of f.entries()) {
      const val = String(v) as Niveau;
      if (!k.startsWith("r:") || !NIV.has(val)) continue;
      const key = k.slice(2);
      const mk = key.split(":")[0];
      if ((p.modules[mk] ?? "aucun") !== val) p.rubriques[key] = val;
    }
    p.actions = Object.fromEntries(ACTIONS.map((a) => [a.key, f.get(`a:${a.key}`) === "on"]));
    p.remiseMax = Math.max(0, Math.min(100, Number(String(f.get("remiseMax") ?? "0").replace(",", ".")) || 0));
  }, `Droits du profil ${label || code} modifiés`, `${BASE}?profil=${encodeURIComponent(code)}&ok=1`);
}

export async function nouveauProfil(f: FormData) {
  const label = String(f.get("label") ?? "").trim().slice(0, 60);
  const depuis = String(f.get("depuis") ?? "VENDEUR");
  if (!label) redirect(`${BASE}?err=nom`);
  const code = label.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 20) || "PROFIL";
  let final = code;
  await enregistrer((s, profils) => {
    const all = profilsFor(s);
    let i = 2;
    while (all.some((p) => p.code === final)) final = `${code}_${i++}`;
    const src = all.find((p) => p.code === depuis) ?? all[1];
    profils.push({ ...structuredClone(src), code: final, label, systeme: false });
  }, `Profil créé : ${label}`, () => `${BASE}?profil=${encodeURIComponent(final)}&ok=1`);
}

export async function supprimerProfil(f: FormData) {
  const code = String(f.get("code") ?? "");
  const { tenant } = await gerant();
  const utilise = Object.values((tenant.settings.company?.profilsUtilisateurs ?? {}) as Record<string, string>).includes(code);
  if (utilise) redirect(`${BASE}?profil=${encodeURIComponent(code)}&err=utilise`);
  if (code === "VENDEUR") redirect(`${BASE}?profil=VENDEUR&err=vendeur`);
  await enregistrer((_s, profils) => profils.filter((p) => p.code !== code), `Profil supprimé : ${code}`, `${BASE}?ok=suppr`);
}

export async function affecterProfils(f: FormData) {
  const { tenant } = await gerant();
  const users = await db.query.users.findMany({ where: and(eq(schema.users.tenantId, tenant.id)), columns: { id: true, role: true } });
  await enregistrer((s) => {
    const codes = new Set(profilsFor(s).map((p) => p.code));
    const map: Record<string, string> = {};
    for (const u of users) {
      const v = String(f.get(`u:${u.id}`) ?? "");
      if (u.role !== "gerant" && codes.has(v) && v !== "GERANT") map[u.id] = v;
    }
    s.company!.profilsUtilisateurs = map;
  }, "Profils des utilisateurs modifiés", `${BASE}?ok=affect#utilisateurs`);
}
