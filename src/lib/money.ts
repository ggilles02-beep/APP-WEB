export function euros(cents: number) {
  return (cents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
}

/** Convertit "12,50" ou "12.5" en centimes. */
export function parseEuros(value: string | null | undefined): number {
  if (!value) return 0;
  const n = Number(String(value).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

/** Part de TVA comprise dans un montant TTC. */
export function vatPart(ttcCents: number, rate: number) {
  return Math.round(ttcCents - ttcCents / (1 + rate / 10000));
}
