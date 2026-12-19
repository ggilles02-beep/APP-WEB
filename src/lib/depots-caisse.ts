import type { Caisse, TenantSettings } from "./metiers";
import { etablissementsFor, type Depot } from "./societe";

/** Retrouve un dépôt par code ou par nom (les anciennes fiches de caisse gardaient le nom, « Principal »). */
function trouver(depots: Depot[], v: string | undefined) {
  if (!v) return undefined;
  return depots.find((d) => d.code === v) ?? depots.find((d) => d.name.toLowerCase() === v.toLowerCase());
}

/** Établissement de la caisse : celui de sa fiche, sinon celui de son dépôt, sinon le premier. */
export function etablissementDeCaisse(s: TenantSettings, c: Caisse): string {
  const { etablissements, depots } = etablissementsFor(s);
  if (c.etablissement && etablissements.some((e) => e.code === c.etablissement)) return c.etablissement;
  return trouver(depots, c.depot)?.etablissement ?? etablissements[0]?.code ?? "E01";
}

/** Dépôts de l'établissement de la caisse (magasin d'abord). */
export function depotsEtablissement(s: TenantSettings, etab: string): Depot[] {
  const rang = (d: Depot) => (d.type === "Magasin" ? 0 : d.type === "Caisse" ? 2 : 1);
  return etablissementsFor(s).depots.filter((d) => d.etablissement === etab).sort((a, b) => rang(a) - rang(b));
}

/** Dépôt par défaut de la caisse (code) : celui de sa fiche s'il est dans son établissement, sinon le dépôt magasin de l'établissement. */
export function depotCaisse(s: TenantSettings, c: Caisse): string {
  const etab = etablissementDeCaisse(s, c);
  const siens = depotsEtablissement(s, etab);
  const d = trouver(siens, c.depot);
  return d?.code ?? siens[0]?.code ?? etablissementsFor(s).depots[0]?.code ?? "D01";
}

/** Dépôts que la caisse peut utiliser : ceux cochés sur sa fiche (de son établissement), toujours avec son dépôt par défaut. */
export function depotsDeCaisse(s: TenantSettings, c: Caisse): string[] {
  const siens = new Set(depotsEtablissement(s, etablissementDeCaisse(s, c)).map((d) => d.code));
  const def = depotCaisse(s, c);
  return [...new Set([def, ...(c.depots ?? []).filter((x) => siens.has(x))])];
}
