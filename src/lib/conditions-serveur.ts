import "server-only";
import { fournisseursDe } from "@/lib/tiers";
import { conditionsSaisie } from "@/lib/conditions";
import type { TenantSettings } from "@/lib/metiers";

/** Conditions d'achat pour la saisie : le fournisseur d'une pièce est saisi par son nom. */
export async function conditionsAchat(tenantId: string, s: TenantSettings) {
  const cs = conditionsSaisie(s, "achat");
  if (!cs.conds.length && !Object.keys(cs.generales).length) return undefined;
  const noms = Object.fromEntries((await fournisseursDe(tenantId)).map((f) => [f.name.trim().toLowerCase(), f.id]));
  return { ...cs, noms };
}
