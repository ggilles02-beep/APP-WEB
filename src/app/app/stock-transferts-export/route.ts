import { FUSEAU } from "@/lib/fuseau";
import { requireRight } from "@/lib/auth";
import { readFilters } from "@/lib/encaissements";
import { logEvent } from "@/lib/events";
import { STATUTS_TR, depotsInfo, listeTransferts } from "@/lib/transferts";

/** Export CSV des transferts (une ligne par article), avec les filtres de la liste. */
export async function GET(req: Request) {
  const { user, tenant } = await requireRight("gestion");
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const f = readFilters({ du: sp.du ?? new Date(Date.now() - 90 * 86400000).toLocaleDateString("fr-CA", { timeZone: FUSEAU }), au: sp.au ?? new Date().toLocaleDateString("fr-CA", { timeZone: FUSEAU }) });
  const rows = await listeTransferts(tenant.id, tenant.settings, { from: f.from, to: f.to, vue: sp.vue, etab: sp.etab, statut: sp.statut, q: sp.q });
  const depots = depotsInfo(tenant.settings);
  const nom = (c: string) => { const d = depots.find((x) => x.code === c); return d ? `${d.code} ${d.name} (${d.etabName})` : c; };
  const esc = (v: string) => (/[;"\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const nb = (n: number | null | undefined) => (n == null ? "" : String(n).replace(".", ","));
  const d = (x: Date | null) => (x ? x.toLocaleString("fr-FR", { timeZone: FUSEAU }) : "");
  const out = [
    ["N°", "Créé le", "De", "Vers", "Statut", "Code", "Article", "Dimension", "Envoyé", "Reçu", "Écart", "PU cession HT", "Montant HT", "Facture", "Émis le", "Émis par", "Reçu le", "Reçu par"].join(";"),
    ...rows.flatMap((t) => t.lines.map((l) => {
      const recu = t.status === "recu" || t.status === "ecart" ? l.recu ?? l.qty : null;
      return [t.ref, d(t.createdAt), nom(t.depotFrom), nom(t.depotTo), STATUTS_TR[t.status]?.label ?? t.status, l.sku ?? "", l.name, l.dimension, nb(l.qty), nb(recu), recu == null ? "" : nb(Math.round((recu - l.qty) * 1000) / 1000), nb((l.prixCents ?? 0) / 100), nb(Math.round((recu ?? l.qty) * (l.prixCents ?? 0)) / 100), t.factureNumber ? "FT" + String(t.factureNumber).padStart(5, "0") : "", d(t.emisLe), t.emisPar ?? "", d(t.recuLe), t.recuPar ?? ""].map((v) => esc(String(v))).join(";");
    })),
  ];
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "export", message: `Export CSV des transferts (${rows.length})` });
  return new Response("﻿" + out.join("\r\n"), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="transferts-${f.from}-${f.to}.csv"` } });
}
