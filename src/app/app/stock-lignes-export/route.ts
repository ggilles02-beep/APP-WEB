import { FUSEAU } from "@/lib/fuseau";
import { requireRight } from "@/lib/auth";
import { readFilters } from "@/lib/encaissements";
import { DEFAULT_ENTREES, DEFAULT_MARKDOWN } from "@/lib/metiers";
import { lignesInternes } from "@/lib/lignes-internes";
import { logEvent } from "@/lib/events";

/** Export CSV des lignes des mouvements internes, avec les mêmes filtres que l'écran. */
export async function GET(req: Request) {
  const { user, tenant } = await requireRight("gestion");
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const f = readFilters({ du: sp.du ?? new Date(Date.now() - 90 * 86400000).toLocaleDateString("fr-CA", { timeZone: FUSEAU }), au: sp.au ?? new Date().toLocaleDateString("fr-CA", { timeZone: FUSEAU }) });
  const rows = await lignesInternes(tenant.id, { from: f.from, to: f.to, type: sp.type, q: sp.q, motif: sp.motif, par: sp.par, tri: sp.tri, sens: sp.sens }, [...(tenant.settings.markdownReasons ?? DEFAULT_MARKDOWN), ...(tenant.settings.entryReasons ?? DEFAULT_ENTREES), "Écart de transfert"]);
  const esc = (v: string) => (/[;"\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const nb = (n: number) => String(n).replace(".", ",");
  const out = [
    ["Date", "N°", "Code", "Article", "Dimension", "Sens", "Quantité", "Stock après", "Motif", "Établissement", "Commentaire", "Utilisateur", "Valeur PA"].join(";"),
    ...rows.map((l) => [
      l.date.toLocaleString("fr-FR", { timeZone: FUSEAU }), l.numero, l.code, l.article, l.dimension, l.type === "sortie" ? "Sortie" : "Entrée",
      nb(l.quantite), l.stockApres == null ? "" : nb(l.stockApres), l.motif, l.etablissement, l.commentaire, l.par, nb(l.valeurCents / 100),
    ].map((v) => esc(String(v))).join(";")),
  ];
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "export", message: `Export CSV des lignes de mouvements internes (${rows.length} lignes)` });
  return new Response("﻿" + out.join("\r\n"), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="lignes-mouvements-internes-${f.from}-${f.to}.csv"` } });
}
