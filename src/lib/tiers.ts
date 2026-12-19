import { FUSEAU } from "@/lib/fuseau";
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Fournisseur } from "@/lib/societe";

/**
 * Table « tiers » (GYL 10 déc.) : clients (et prospects) et fournisseurs dans une seule table, distingués par type.
 * Les fournisseurs étaient avant dans les réglages de l'entreprise (company.fournisseurs, gardés comme copie).
 */
export const TYPES_TIERS = { client: "Client", fournisseur: "Fournisseur" } as const;
export type TypeTiers = keyof typeof TYPES_TIERS;

const T = schema.customers; // table « tiers » (nom gardé dans le code pour ne rien casser)
/** Condition « est un client » à ajouter aux listes de clients. */
export const estClient = eq(T.type, "client");

type Ligne = typeof schema.customers.$inferSelect;
const fr = (d: Date | null | undefined) => (d ? d.toLocaleString("fr-FR", { timeZone: FUSEAU, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : undefined);

/** Ligne de la table tiers → fiche fournisseur (forme utilisée par les écrans). */
export function versFournisseur(r: Ligne): Fournisseur & { id: string } {
  const { contact = "", delai = "", ...profile } = r.profile ?? {};
  return {
    id: r.id, code: r.code ?? "", name: r.name, contact, email: r.email ?? "", phone: r.phone ?? "",
    delai: delai !== "" && Number.isFinite(Number(delai)) ? Number(delai) : null,
    profile, closed: r.closed, marketing: r.marketingConsent,
    createdAt: fr(r.createdAt), createdBy: r.createdBy ?? undefined, updatedAt: fr(r.updatedAt), updatedBy: r.updatedBy ?? undefined,
  };
}

/** Fichier fournisseurs de l'entreprise (table tiers, type fournisseur), par nom. */
export async function fournisseursDe(tenantId: string): Promise<(Fournisseur & { id: string })[]> {
  const rows = await db.select().from(T).where(and(eq(T.tenantId, tenantId), eq(T.type, "fournisseur"))).orderBy(asc(T.name));
  return rows.map(versFournisseur);
}

/** Crée ou met à jour une fiche fournisseur (id connu = mise à jour). */
export async function enregistrerFournisseur(tenantId: string, f: Fournisseur & { id?: string }, par: string) {
  const profile: Record<string, string> = { ...(f.profile ?? {}) };
  if (f.contact) profile.contact = f.contact; else delete profile.contact;
  if (f.delai != null) profile.delai = String(f.delai); else delete profile.delai;
  const v = {
    code: f.code || null, name: f.name, email: f.email || null, phone: f.phone || null,
    closed: !!f.closed, marketingConsent: !!f.marketing, profile, kind: "entreprise",
  };
  if (f.id) {
    await db.update(T).set({ ...v, updatedBy: par, updatedAt: new Date() }).where(and(eq(T.id, f.id), eq(T.tenantId, tenantId), eq(T.type, "fournisseur")));
    return f.id;
  }
  const [r] = await db.insert(T).values({ ...v, tenantId, type: "fournisseur", createdBy: par }).returning({ id: T.id });
  return r.id;
}

/** Prochain code fournisseur libre (F0001, F0002…). */
export const prochainCodeFournisseur = (all: { code: string }[]) =>
  "F" + String(Math.max(0, ...all.map((x) => (/^F\d+$/.test(x.code) ? Number(x.code.slice(1)) : 0))) + 1).padStart(4, "0");
