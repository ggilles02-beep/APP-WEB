"use server";

import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { logEvent } from "@/lib/events";
import { executer, type Resultat } from "@/lib/requetes";
import { accesRequetes, poserDeverrouillage, retirerDeverrouillage } from "./acces";

export async function deverrouiller(_: string | null, f: FormData): Promise<string | null> {
  const { user, tenant, habilite } = await accesRequetes();
  if (!habilite) redirect("/app?refus=1");
  const ok = await bcrypt.compare(String(f.get("password") ?? ""), user.passwordHash);
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "requete", message: ok ? "Requêtes SQL : déverrouillage" : "Requêtes SQL : mot de passe refusé" });
  if (!ok) return "Mot de passe incorrect";
  await poserDeverrouillage(user.id, tenant.id);
  redirect("/app/parametres/requetes");
}

export async function verrouiller() {
  await retirerDeverrouillage();
  redirect("/app/parametres/requetes");
}

export async function lancer(_: Resultat | null, f: FormData): Promise<Resultat | null> {
  const { user, tenant, habilite, deverrouille } = await accesRequetes();
  if (!habilite) redirect("/app?refus=1");
  if (!deverrouille) return { ok: false, erreur: "Session expirée : saisis à nouveau ton mot de passe (recharge la page).", ms: 0 };
  const texte = String(f.get("sql") ?? "");
  const ecriture = f.get("mode") === "ecriture";
  if (ecriture && String(f.get("confirme") ?? "").trim().toUpperCase() !== "MODIFIER") {
    return { ok: false, erreur: "Mode écriture : tape MODIFIER dans la case de confirmation.", ms: 0 };
  }
  const r = await executer(tenant.id, texte, ecriture);
  const bilan = r.ok ? (r.touchees != null ? `${r.touchees} ligne(s) touchée(s)` : `${r.total} ligne(s)`) : `erreur : ${r.erreur}`;
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "requete", message: `[${ecriture ? "écriture" : "lecture"}] ${texte.trim().slice(0, 900)} → ${bilan} (${r.ms} ms)` });
  return r;
}
