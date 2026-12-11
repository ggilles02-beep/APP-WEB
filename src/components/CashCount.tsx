"use client";

import { useState } from "react";
import { euros } from "@/lib/money";

/** Comptage des espèces à la clôture : calcule l'écart avec les espèces attendues. */
export default function CashCount({ denominations, expected, title = "Comptage des espèces (facultatif)", hint = "Indique le nombre de pièces et billets dans le tiroir (hors fond de caisse).", name = "counted" }: { denominations: number[]; expected: number; title?: string; hint?: string; name?: string }) {
  const [counts, setCounts] = useState<Record<number, string>>({});
  const total = denominations.reduce((a, d) => a + d * (Number(counts[d]) || 0), 0);
  const touched = Object.values(counts).some((v) => v !== "");
  const diff = total - expected;
  return (
    <div className="card" style={{ marginTop: "1rem" }}>
      <b>{title}</b>
      <p className="muted" style={{ marginTop: ".2rem" }}>{hint}</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: ".5rem" }}>
        {denominations.map((d) => (
          <label key={d} className="row" style={{ fontWeight: 400, flexWrap: "nowrap" }}>
            <span style={{ minWidth: 60 }}>{euros(d)}</span>
            <input
              type="number"
              min={0}
              value={counts[d] ?? ""}
              onChange={(e) => setCounts({ ...counts, [d]: e.target.value })}
              style={{ width: 70 }}
            />
          </label>
        ))}
      </div>
      <div className="row" style={{ marginTop: ".8rem" }}>
        <span>Compté : <b>{euros(total)}</b></span>
        <span>Attendu : <b>{euros(expected)}</b></span>
        {touched && (
          <span style={{ color: diff === 0 ? "#059669" : "#dc2626" }}>
            Écart : <b>{diff > 0 ? "+" : ""}{euros(diff)}</b>
          </span>
        )}
      </div>
      <input type="hidden" name={name} value={touched ? String(total) : ""} />
    </div>
  );
}
