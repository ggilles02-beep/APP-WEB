import { euros } from "@/lib/money";
import { PAYMENT_LABELS, formatVat } from "@/lib/metiers";

/** Totaux par moyen de paiement et par taux de TVA (clôture Z, fermeture de journée). */
export function Totals({ byPayment, byVat, labels }: { byPayment: Record<string, number>; byVat: Record<string, { ht: number; tva: number; ttc: number }>; labels?: Record<string, string> }) {
  return (
    <div className="grid2" style={{ gap: "1rem" }}>
      <table className="list">
        <thead><tr><th>Moyen de paiement</th><th className="num">Montant</th></tr></thead>
        <tbody>
          {Object.entries(byPayment).map(([m, v]) => (
            <tr key={m}><td>{labels?.[m] ?? PAYMENT_LABELS[m] ?? m}</td><td className="num">{euros(v)}</td></tr>
          ))}
        </tbody>
      </table>
      <table className="list">
        <thead><tr><th>TVA</th><th className="num">HT</th><th className="num">TVA</th><th className="num">TTC</th></tr></thead>
        <tbody>
          {Object.entries(byVat).map(([r, v]) => (
            <tr key={r}><td>{formatVat(Number(r))}</td><td className="num">{euros(v.ht)}</td><td className="num">{euros(v.tva)}</td><td className="num">{euros(v.ttc)}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

