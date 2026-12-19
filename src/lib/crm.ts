import { FUSEAU } from "@/lib/fuseau";
// CRM (GYL 12 déc.) : étapes du pipeline, relances, calculs communs.
import { FUSEAU } from "@/lib/fuseau";
import type { TenantSettings } from "./metiers";
import { socNum, socStr } from "./societe";

export const TYPES_INTERACTION: Record<string, string> = { appel: "Appel", mail: "E-mail", visite: "Visite", note: "Note" };
export const estGagne = (e: string) => /gagn/i.test(e);
export const estPerdu = (e: string) => /perdu/i.test(e);

/** Étapes du pipeline réglées dans Administration › Gestion commerciale › CRM. */
export function etapesCrm(s: TenantSettings): string[] {
  const l = socStr(s, "crm", "etapes").split(",").map((x) => x.trim()).filter(Boolean);
  return l.length >= 2 ? [...new Set(l)] : ["Nouveau", "Qualifié", "Proposition", "Négociation", "Gagné", "Perdu"];
}
/** Probabilité proposée pour une étape : croît le long du pipeline, 100 pour gagné, 0 pour perdu. */
export function probaEtape(etapes: string[], etape: string): number {
  if (estGagne(etape)) return 100;
  if (estPerdu(etape)) return 0;
  const ouvertes = etapes.filter((e) => !estGagne(e) && !estPerdu(e));
  const i = Math.max(0, ouvertes.indexOf(etape));
  return Math.min(90, Math.round(10 + (i * 80) / Math.max(1, ouvertes.length)));
}
export const delaiInactif = (s: TenantSettings) => Math.max(1, socNum(s, "crm", "relanceInactif") || 90);
export const delaiProspect = (s: TenantSettings) => Math.max(1, socNum(s, "crm", "relanceProspect") || 7);

export const aujourdhui = () => new Date().toLocaleDateString("sv-SE", { timeZone: FUSEAU });
export const plusJours = (j: number) => new Date(Date.now() + j * 86400000).toLocaleDateString("sv-SE", { timeZone: FUSEAU });
export const frDate = (d?: string | null) => (d ? d.split("-").reverse().join("/") : "—");
