import { estScenario, etabsDe, scenariosDe, type Scenario } from "@/lib/previsionnel";
import type { TenantSettings } from "@/lib/metiers";

export type SPPrev = { annee?: string; scenario?: string; etab?: string; indic?: string; axe?: string; vue?: string };
/** Lecture des filtres communs (année, scénario, établissement ; « » = consolidé). */
export function filtresPrev(sp: SPPrev, s: TenantSettings) {
  const annee = Number(sp.annee) || new Date().getFullYear();
  const scenario: Scenario = estScenario(sp.scenario, s) ? sp.scenario! : "realiste";
  const scenarios = scenariosDe(s).map(({ key, label }) => ({ key, label }));
  const e = etabsDe(s);
  const etab = e.list.some((x) => x.code === sp.etab) ? sp.etab! : "";
  const qs = new URLSearchParams({ annee: String(annee), scenario, etab }).toString();
  return { scenarios, annee, scenario, etab, etabs: e.list, nomEtab: e.nom(etab), qs };
}
