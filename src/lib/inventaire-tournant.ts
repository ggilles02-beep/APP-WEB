import { jourLocal } from "@/lib/fuseau";
import "server-only";
import { eq, and } from "drizzle-orm";
import { db, schema } from "@/db";
import type { TenantSettings } from "./metiers";
import { socNum } from "./societe";
import { listeDepots } from "./inventaire-depots";

/** Durée du cycle des inventaires tournants, en jours (Administration > Stock). */
export function cycleInventaire(settings: TenantSettings): number {
  const n = socNum(settings, "stock", "cycleInventaire");
  return n && n > 0 ? Math.round(n) : 90;
}

/**
 * Date du dernier comptage de chaque article dans un dépôt : inventaires VALIDÉS de ce magasin et de ce dépôt,
 * lignes réellement comptées. Aucune saisie en plus : le suivi se déduit des inventaires faits.
 */
export async function derniersComptages(tenantId: string, etab: string, depot: string): Promise<Map<string, string>> {
  const invs = await db.query.inventories.findMany({
    where: and(eq(schema.inventories.tenantId, tenantId), eq(schema.inventories.status, "valide")),
    columns: { etablissement: true, depot: true, dateInventaire: true, validatedAt: true, lines: true },
  });
  const res = new Map<string, string>();
  for (const i of invs) {
    if (i.etablissement !== etab || !listeDepots(i.depot).includes(depot)) continue;
    const jour = i.dateInventaire ?? (i.validatedAt ? jourLocal(i.validatedAt) : "");
    if (!jour) continue;
    for (const l of i.lines) if (l.counted !== null && (res.get(l.productId) ?? "") < jour) res.set(l.productId, jour);
  }
  return res;
}

const MS = 86400000;
/** Vrai si le dernier comptage date de moins de `cycle` jours (aujourd'hui compris). */
export function dansLeCycle(dernier: string | undefined, cycle: number, aujourdhui: string) {
  if (!dernier) return false;
  return (Date.parse(aujourdhui) - Date.parse(dernier)) / MS < cycle;
}
