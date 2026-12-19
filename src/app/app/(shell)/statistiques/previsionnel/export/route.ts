import { requireUser } from "@/lib/auth";
import { MOIS, synthese } from "@/lib/previsionnel";
import { filtresPrev } from "../commun";

/** Export CSV : objectif, réalisé et écart de chaque indicateur, mois par mois, plus le résultat et la trésorerie. */
export async function GET(req: Request) {
  const { tenant } = await requireUser();
  const u = new URL(req.url);
  const { annee, scenario, etab, nomEtab } = filtresPrev(Object.fromEntries(u.searchParams), tenant.settings);
  const S = await synthese(tenant, annee, scenario, etab);
  const n = (c: number, unite = "eur") => (unite === "eur" ? (c / 100).toFixed(2).replace(".", ",") : String(c));
  const rows: string[][] = [["Prévisionnel", String(annee), scenario, nomEtab], [], ["Indicateur", "Série", ...MOIS, "Total"]];
  for (const l of S.lignes) {
    rows.push([l.label, "Objectif", ...l.obj.map((v) => n(v, l.unite)), n(l.objAnnuel, l.unite)]);
    rows.push([l.label, "Réalisé", ...l.reel.map((v, m) => (m < S.ecoules ? n(v, l.unite) : "")), n(l.reelCumul, l.unite)]);
  }
  rows.push([], ["Résultat", "Budget", ...S.prev.resultat.map((v) => n(v))], ["Résultat", "Atterrissage", ...S.proj.resultat.map((v) => n(v))]);
  rows.push(["Trésorerie fin de mois", "", ...S.treso.fin.map((v) => n(v))]);
  const csv = "﻿" + rows.map((r) => r.map((c) => (/[;"\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(";")).join("\r\n");
  return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="previsionnel-${annee}-${scenario}${etab ? `-${etab}` : ""}.csv"` } });
}
