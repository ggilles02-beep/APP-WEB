import { FUSEAU } from "@/lib/fuseau";
import { libellePaiement } from "@/lib/modes-paiement";
import { perimetreVentes, ticketsDuPerimetre } from "@/lib/ventes-perimetre";
import { requireUser } from "@/lib/auth";
import { listEncaissements, readFilters } from "@/lib/encaissements";
import { PAYMENT_LABELS } from "@/lib/metiers";

// Export CSV (séparateur « ; », lisible directement par Excel en français).
export async function GET(req: Request) {
  const { tenant, d } = await requireUser();
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const f = readFilters(sp);
  const per = await perimetreVentes(tenant.settings, d, sp.etab, sp.caisse);
  const ids = await ticketsDuPerimetre(tenant.id, tenant.settings, per, f.from, f.to);
  const garde = ids ? new Set(ids) : null;
  const rows = (await listEncaissements(tenant.id, f)).filter((r) => !garde || garde.has(r.saleId));

  const esc = (v: string) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = [
    ["Date", "Heure", "Ticket", "Moyen de paiement", "Montant", "Vendeur", "Client", "Table", "Statut"].join(";"),
    ...rows.map((r) =>
      [
        r.createdAt.toLocaleDateString("fr-FR", { timeZone: FUSEAU }),
        r.createdAt.toLocaleTimeString("fr-FR", { timeZone: FUSEAU, hour: "2-digit", minute: "2-digit" }),
        String(r.number),
        libellePaiement(tenant.settings, r.method),
        (r.amount / 100).toFixed(2).replace(".", ","),
        r.seller ?? "",
        r.customer ?? "",
        r.extra.table ?? "",
        r.closed ? "Clôturé" : "En caisse",
      ]
        .map(esc)
        .join(";"),
    ),
  ];
  return new Response("﻿" + lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="encaissements_${f.from}_${f.to}.csv"`,
    },
  });
}
