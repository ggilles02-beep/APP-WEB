import "server-only";
// Rapports imprimables (GYL 10 déc.) : après un calcul de prix de revient ou un import, un rapport A4 gardé en base (table preferences, clé « rapport:<id> »).
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";

export type SectionRapport = { titre: string; colonnes: string[]; num?: number[]; lignes: (string | number)[][]; total?: (string | number)[] };
export type Rapport = {
  titre: string; date: string; par: string;
  infos: [string, string][]; compteurs?: [string, string | number][]; sections: SectionRapport[]; notes?: string[];
};

export async function enregistrerRapport(tenantId: string, r: Omit<Rapport, "date">) {
  const id = randomUUID();
  await db.insert(schema.preferences).values({ tenantId, userId: "", cle: `rapport:${id}`, valeur: { ...r, date: new Date().toISOString() } });
  return id;
}

export async function lireRapport(tenantId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const p = await db.query.preferences.findFirst({ where: and(eq(schema.preferences.tenantId, tenantId), eq(schema.preferences.userId, ""), eq(schema.preferences.cle, `rapport:${id}`)) });
  return (p?.valeur as Rapport | undefined) ?? null;
}

/** Adresse du rapport, avec la page où revenir (adresse interne seulement). */
export const lienRapport = (id: string, retour?: string) => `/app/rapport?id=${id}${retour && retour.startsWith("/app/") ? `&retour=${encodeURIComponent(retour)}` : ""}`;
