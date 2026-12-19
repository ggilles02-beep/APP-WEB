"use client";

import { useState } from "react";
import { euros } from "@/lib/money";

/** Comptage des espèces à la clôture : calcule l'écart avec les espèces attendues. */
export default function CashCount({ denominations, expected, title = "Comptage des espèces (facultatif)", hint = "Indique le nombre de pièces et billets dans le tiroir (hors fond de caisse).", name = "counted", aveugle = false, direct = false }: { direct?: boolean; aveugle?: boolean; denominations: number[]; expected: number; title?: string; hint?: string; name?: string }) {
  const [counts, setCounts] = useState<Record<number, string>>({});
  const [montant, setMontant] = useState("");
  const total = direct ? Math.round((Number(montant.replace(",", ".")) || 0) * 100) : denominations.reduce((a, d) => a + d * (Number(counts[d]) || 0), 0);
  const touched = direct ? montant !== "" : Object.values(counts).some((v) => v !== "");
  const diff = total - expected;
  return (
    <div className="card" style={{ marginTop: "1rem" }}>
      <b>{title}</b>
      <p className="muted" style={{ marginTop: ".2rem" }}>{hint}</p>
      {direct ? (
        <div className="cc-cell" style={{ maxWidth: 200 }}>
          <label htmlFor={`cc-${name}-montant`}>Montant compté (€)</label>
          <input id={`cc-${name}-montant`} inputMode="decimal" value={montant} onChange={(e) => setMontant(e.target.value)} />
        </div>
      ) : <div className="cc-grille">
        {denominations.map((d) => (
          <div key={d} className="cc-cell">
            <label htmlFor={`cc-${name}-${d}`}>{euros(d)}</label>
            <input
              id={`cc-${name}-${d}`}
              type="number"
              min={0}
              inputMode="numeric"
              value={counts[d] ?? ""}
              onChange={(e) => setCounts({ ...counts, [d]: e.target.value })}
            />
          </div>
        ))}
      </div>}
      <div className="row" style={{ marginTop: ".8rem" }}>
        <span>Compté : <b>{euros(total)}</b></span>
        {!aveugle && <span>Attendu : <b>{euros(expected)}</b></span>}
        {touched && !aveugle && (
          <span style={{ color: diff === 0 ? "#059669" : "#dc2626" }}>
            Écart : <b>{diff > 0 ? "+" : ""}{euros(diff)}</b>
          </span>
        )}
      </div>
      <input type="hidden" name={name} value={touched ? String(total) : ""} />
    </div>
  );
}
