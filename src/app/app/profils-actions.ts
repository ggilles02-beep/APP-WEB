"use server";

import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { currentUser } from "@/lib/auth";

/**
 * Profils d'affichage (GYL 12 déc.) des écrans à colonnes au choix : colonnes, ordre, tri, cases articles et filtres, enregistrés sous un nom.
 * Public = visible de tout le monde ; privé = visible de son créateur et du gérant. Modifier ou supprimer : le créateur, ou le gérant.
 * Un profil par défaut au choix de chaque utilisateur.
 */
export type ConfigProfil = { colonnes: string[]; tri: { cle: string; sens: 1 | -1 } | null; query: string; entete?: string };
type ProfilStocke = { id: string; nom: string; public: boolean; auteur: string; auteurNom: string; config: ConfigProfil; maj: string };
export type ProfilVu = { id: string; nom: string; public: boolean; auteurNom: string; mien: boolean; modifiable: boolean; config: ConfigProfil };

const cle = (tableId: string) => `profils:${tableId}`;
const idOk = (t: string) => /^[a-z0-9:_-]{1,60}$/i.test(t);

async function lire(tenantId: string, tableId: string): Promise<ProfilStocke[]> {
  const r = await db.query.preferences.findFirst({ where: and(eq(schema.preferences.tenantId, tenantId), eq(schema.preferences.userId, ""), eq(schema.preferences.cle, cle(tableId))) });
  return Array.isArray(r?.valeur) ? (r!.valeur as ProfilStocke[]) : [];
}
async function ecrire(tenantId: string, tableId: string, l: ProfilStocke[]) {
  await db.insert(schema.preferences).values({ tenantId, userId: "", cle: cle(tableId), valeur: l, updatedAt: new Date() })
    .onConflictDoUpdate({ target: [schema.preferences.tenantId, schema.preferences.userId, schema.preferences.cle], set: { valeur: l, updatedAt: new Date() } });
}
async function lireDefauts(tenantId: string, userId: string) {
  const r = await db.query.preferences.findFirst({ where: and(eq(schema.preferences.tenantId, tenantId), eq(schema.preferences.userId, userId), eq(schema.preferences.cle, "profils_defaut")) });
  return (r?.valeur && typeof r.valeur === "object" ? r.valeur : {}) as Record<string, string>;
}

export async function listerProfils(tableId: string): Promise<{ profils: ProfilVu[]; defaut: string | null }> {
  if (!idOk(tableId)) return { profils: [], defaut: null };
  const { user, tenant } = await currentUser();
  const gerant = user.role === "gerant";
  const vus = (await lire(tenant.id, tableId)).filter((p) => p.public || p.auteur === user.id || gerant);
  const defauts = await lireDefauts(tenant.id, user.id);
  const profils = vus.map((p) => ({ id: p.id, nom: p.nom, public: p.public, auteurNom: p.auteurNom, mien: p.auteur === user.id, modifiable: gerant || p.auteur === user.id, config: p.config }))
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  const d = defauts[tableId];
  return { profils, defaut: d && profils.some((p) => p.id === d) ? d : null };
}

export async function enregistrerProfil(tableId: string, p: { id?: string; nom: string; public: boolean; config: ConfigProfil }): Promise<{ ok: boolean; id?: string; erreur?: string }> {
  if (!idOk(tableId)) return { ok: false, erreur: "Écran inconnu" };
  const nom = p.nom.trim().slice(0, 60);
  if (!nom) return { ok: false, erreur: "Donne un nom au profil" };
  const config: ConfigProfil = { colonnes: (p.config.colonnes ?? []).filter((c) => typeof c === "string").slice(0, 200), tri: p.config.tri ?? null, query: String(p.config.query ?? "").slice(0, 2000), entete: ["code", "nom", "les-deux"].includes(String(p.config.entete)) ? String(p.config.entete) : undefined };
  const { user, tenant } = await currentUser();
  const gerant = user.role === "gerant";
  const liste = await lire(tenant.id, tableId);
  const existant = p.id ? liste.find((x) => x.id === p.id) : undefined;
  if (p.id && !existant) return { ok: false, erreur: "Profil introuvable" };
  if (existant && !(gerant || existant.auteur === user.id)) return { ok: false, erreur: "Seul le créateur ou l'administrateur peut modifier ce profil" };
  // Un nom n'est utilisé qu'une fois parmi les profils que la personne peut voir.
  const visibles = liste.filter((x) => x.public || x.auteur === user.id || gerant);
  if (visibles.some((x) => x.id !== existant?.id && x.nom.toLowerCase() === nom.toLowerCase())) return { ok: false, erreur: "Ce nom existe déjà" };
  const nouveau: ProfilStocke = { id: existant?.id ?? randomUUID(), nom, public: Boolean(p.public), auteur: existant?.auteur ?? user.id, auteurNom: existant?.auteurNom ?? user.name, config, maj: new Date().toISOString() };
  await ecrire(tenant.id, tableId, existant ? liste.map((x) => (x.id === existant.id ? nouveau : x)) : [...liste, nouveau]);
  return { ok: true, id: nouveau.id };
}

export async function supprimerProfil(tableId: string, id: string): Promise<{ ok: boolean; erreur?: string }> {
  if (!idOk(tableId)) return { ok: false, erreur: "Écran inconnu" };
  const { user, tenant } = await currentUser();
  const liste = await lire(tenant.id, tableId);
  const p = liste.find((x) => x.id === id);
  if (!p) return { ok: false, erreur: "Profil introuvable" };
  if (!(user.role === "gerant" || p.auteur === user.id)) return { ok: false, erreur: "Seul le créateur ou l'administrateur peut supprimer ce profil" };
  await ecrire(tenant.id, tableId, liste.filter((x) => x.id !== id));
  return { ok: true };
}

export async function definirProfilDefaut(tableId: string, id: string | null) {
  if (!idOk(tableId)) return;
  const { user, tenant } = await currentUser();
  const d = await lireDefauts(tenant.id, user.id);
  if (id) d[tableId] = id; else delete d[tableId];
  await db.insert(schema.preferences).values({ tenantId: tenant.id, userId: user.id, cle: "profils_defaut", valeur: d, updatedAt: new Date() })
    .onConflictDoUpdate({ target: [schema.preferences.tenantId, schema.preferences.userId, schema.preferences.cle], set: { valeur: d, updatedAt: new Date() } });
}
