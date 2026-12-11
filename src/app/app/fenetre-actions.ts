"use server";

import { currentUser } from "@/lib/auth";

/** Adresse du lanceur local (installateur Windows) qui sait arrêter l'application et la base ; absent en ligne. */
export async function controleLocal(): Promise<string | null> {
  return process.env.VERCEL ? null : (process.env.CAISSE_CONTROLE_URL || null);
}

/** « Quitter et arrêter le serveur » (installation locale seulement, GYL 11 déc.). */
export async function arreterServeurLocal(): Promise<{ ok: boolean; error?: string }> {
  await currentUser();
  const url = await controleLocal();
  if (!url) return { ok: false, error: "Arrêt du serveur non disponible ici." };
  try {
    const r = await fetch(url.replace(/\/$/, "") + "/arreter", { signal: AbortSignal.timeout(3000) });
    return { ok: r.ok || r.status < 500 };
  } catch {
    // Le lanceur coupe souvent la connexion en s'arrêtant : l'arrêt est lancé.
    return { ok: true };
  }
}
