import { requireUser } from "@/lib/auth";
import { listEncaissements, readFilters } from "@/lib/encaissements";
import { PAYMENT_LABELS } from "@/lib/metiers";

// Export CSV (séparateur « ; », lisible directement par Excel en français).
export async function GET(req: Request) {
  const { tenant } = await requireUser();
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const f = readFilters(sp);
  const rows = await listEncaissements(tenant.id, f);

  const esc = (v: string) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = [
    ["Date", "Heure", "Ticket", "Moyen de paiement", "Montant", "Vendeur", "Client", "Table", "Statut"].join(";"),
    ...rows.map((r) =>
      [
        r.createdAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" }),
        r.createdAt.toLocaleTimeString("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" }),
        String(r.number),
        PAYMENT_LABELS[r.method] ?? r.method,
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
