import { requireUser } from "@/lib/auth";
import { MESURES, MODELES, lireConfig, modeleDepuis } from "@/lib/analyses-modeles";
import { executer } from "@/lib/analyses";
import { perimetreVentes } from "@/lib/ventes-perimetre";
import { logEvent } from "@/lib/events";

/** Export Excel (CSV) d'une analyse, avec les réglages de l'adresse. */
export async function GET(req: Request) {
  const { user, tenant, d } = await requireUser();
  const url = new URL(req.url);
  const raw: Record<string, string | string[]> = {};
  for (const k of new Set(url.searchParams.keys())) { const all = url.searchParams.getAll(k); raw[k] = all.length > 1 ? all : all[0]; }
  const sp = lireConfig(raw);
  const base = (tenant.settings.analyses ?? []).find((m) => m.id === sp.modele) ?? MODELES.find((m) => m.id === sp.modele);
  if (!base) return new Response("Modèle introuvable", { status: 404 });
  const m = modeleDepuis(base, sp);
  const per = await perimetreVentes(tenant.settings, d, m.filtres?.etab);
  m.filtres = { ...m.filtres, etab: per.choix.join(",") || undefined };
  const r = await executer(tenant, m, sp.du, sp.au);
  const mes = m.mesures.map((k) => MESURES.find((x) => x.key === k)!).filter(Boolean);
  const num = (v: number | undefined, f: string) => { const x = v ?? 0; return (f === "eur" ? (x / 100).toFixed(2) : f === "pct" ? x.toFixed(1) : String(Math.round(x * 100) / 100)).replace(".", ","); };
  const esc = (v: string) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = [
    [...r.nomsAxes, ...mes.map((x) => x.label + (x.format === "eur" ? " (€)" : x.format === "pct" ? " (%)" : ""))].map(esc).join(";"),
    ...r.lignes.map((l) => [...l.cles.map(esc), ...mes.map((x) => num(l.v[x.key], x.format))].join(";")),
    ["Total", ...r.nomsAxes.slice(1).map(() => ""), ...mes.map((x) => (x.key === "rang" ? "" : num(r.total[x.key], x.format)))].join(";"),
  ];
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "export", message: `Export de l'analyse « ${m.nom} » (${r.from} au ${r.to})` });
  const nom = m.nom.normalize("NFD").replace(/[^\w]+/g, "_").replace(/^_|_$/g, "").toLowerCase();
  return new Response("﻿" + lines.join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${nom}_${r.from}_${r.to}.csv"` },
  });
}
