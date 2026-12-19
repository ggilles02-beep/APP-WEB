import { and, eq, gte, lte, asc } from "drizzle-orm";
import { db, schema } from "@/db";

/** Pourboires d'une période (jours AAAA-MM-JJ, bornes comprises), regroupés par serveur et par mode. Hors ticket, hors TVA. */
export async function pourboiresPeriode(tenantId: string, du: string, au: string, caisse?: string) {
  const rows = await db.query.pourboires.findMany({
    where: and(eq(schema.pourboires.tenantId, tenantId), gte(schema.pourboires.workDate, du), lte(schema.pourboires.workDate, au), ...(caisse ? [eq(schema.pourboires.caisseCode, caisse)] : [])),
    orderBy: asc(schema.pourboires.createdAt),
  });
  const parServeur = new Map<string, { nom: string; carte: number; especes: number; n: number }>();
  for (const r of rows) {
    const k = r.userId ?? r.userName;
    const e = parServeur.get(k) ?? { nom: r.userName, carte: 0, especes: 0, n: 0 };
    if (r.method === "especes") e.especes += r.amountCents; else e.carte += r.amountCents;
    e.n++; parServeur.set(k, e);
  }
  const carte = rows.filter((r) => r.method !== "especes").reduce((s, r) => s + r.amountCents, 0);
  const especes = rows.filter((r) => r.method === "especes").reduce((s, r) => s + r.amountCents, 0);
  return { rows, serveurs: [...parServeur.values()].sort((a, b) => a.nom.localeCompare(b.nom, "fr")), carte, especes, total: carte + especes };
}

/** Pourboires d'une journée de caisse (fermeture, Z). */
export async function pourboiresDeJournee(tenantId: string, dayId: string) {
  const rows = await db.query.pourboires.findMany({ where: and(eq(schema.pourboires.tenantId, tenantId), eq(schema.pourboires.dayId, dayId)) });
  const carte = rows.filter((r) => r.method !== "especes").reduce((s, r) => s + r.amountCents, 0);
  const especes = rows.filter((r) => r.method === "especes").reduce((s, r) => s + r.amountCents, 0);
  return { carte, especes, n: rows.length };
}
