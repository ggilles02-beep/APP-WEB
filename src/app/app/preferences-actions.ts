"use server";

import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { currentUser } from "@/lib/auth";

// Données autrefois gardées dans le navigateur, désormais en base (partagées entre les postes).
const CLES: Record<string, "entreprise" | "utilisateur"> = {
  caisse_attente: "entreprise", // tickets mis en attente
  recherches_articles: "utilisateur", // recherches d'articles enregistrées
  etiquettes_modele: "utilisateur", // modèle d'étiquette choisi et 1re étiquette
  etiquettes_modeles: "entreprise", // modèles d'étiquettes de l'entreprise
  etablissement: "utilisateur", // établissement de travail (stock local)
  colonnes_tableaux: "utilisateur", // colonnes affichées des listes d'articles et d'états de stock, par tableau
  colonnes_saisie: "utilisateur", // ordre des colonnes des grilles de saisie, par écran (GYL 10 déc.)
};

async function cible(cle: string) {
  const portee = CLES[cle];
  if (!portee) throw new Error("Préférence inconnue");
  const { user, tenant } = await currentUser();
  return { tenantId: tenant.id, userId: portee === "utilisateur" ? user.id : "" };
}

export async function lirePreference(cle: string): Promise<unknown> {
  const c = await cible(cle);
  const r = await db.query.preferences.findFirst({ where: and(eq(schema.preferences.tenantId, c.tenantId), eq(schema.preferences.userId, c.userId), eq(schema.preferences.cle, cle)) });
  return r?.valeur ?? null;
}

export async function ecrirePreference(cle: string, valeur: unknown) {
  const c = await cible(cle);
  const json = JSON.stringify(valeur ?? null);
  if (json.length > 200_000) throw new Error("Trop volumineux");
  await db
    .insert(schema.preferences)
    .values({ ...c, cle, valeur: JSON.parse(json), updatedAt: new Date() })
    .onConflictDoUpdate({ target: [schema.preferences.tenantId, schema.preferences.userId, schema.preferences.cle], set: { valeur: JSON.parse(json), updatedAt: new Date() } });
}
