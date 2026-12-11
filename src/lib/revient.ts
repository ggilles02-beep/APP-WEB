// Calcul du prix de revient d'une réception (GYL 9 déc. : « en fonction du montant de douane, transport, stockage… »).
export type Methode = "valeur" | "quantite" | "poids" | "manuel";
export const METHODES: Record<Methode, string> = { valeur: "Au prorata de la valeur", quantite: "Au prorata de la quantité", poids: "Au prorata du poids", manuel: "À la main, par ligne" };
export const TYPES_FRAIS_DEFAUT = ["Transport", "Douane", "Stockage", "Assurance", "Manutention", "Autres frais"];
export type FraisRevient = { label: string; cents: number; methode: Methode };
export type LigneRevient = { cle: string; productId: string; name: string; sku?: string | null; qty: number; paCents: number; ecoCents?: number; poids?: number; manuelCents?: number };
export type RevientCalcule = { cle: string; productId: string; qty: number; paNetCents: number; fraisCents: number; ecoCents: number; revientUnitCents: number; revientTotalCents: number };

/**
 * Répartit chaque frais sur les lignes selon sa méthode (valeur = PA net × qté, quantité, poids × qté ; « manuel » = montants
 * saisis par ligne), applique la remise de pied au prix d'achat et ajoute l'éco-participation unitaire si elle entre dans le revient.
 */
export function calculRevient(lignes: LigneRevient[], frais: FraisRevient[], o: { remisePct?: number; eco?: boolean } = {}): { lignes: RevientCalcule[]; totalFrais: number; nonReparti: number } {
  const k = 1 - Math.min(100, Math.max(0, o.remisePct ?? 0)) / 100;
  const base = lignes.map((l) => ({ l, pa: Math.round(l.paCents * k) }));
  const parts = new Map<string, number>(lignes.map((l) => [l.cle, 0]));
  let nonReparti = 0;
  for (const f of frais) {
    if (!f.cents) continue;
    if (f.methode === "manuel") continue;
    const poids = base.map(({ l, pa }) => (f.methode === "valeur" ? pa * l.qty : f.methode === "quantite" ? l.qty : (l.poids ?? 0) * l.qty));
    const tot = poids.reduce((a, b) => a + b, 0);
    if (!tot) { nonReparti += f.cents; continue; }
    // Répartition au centime près : le reste va à la dernière ligne qui a un poids.
    let reste = f.cents;
    const dernier = poids.map((p, i) => (p > 0 ? i : -1)).filter((i) => i >= 0).pop()!;
    poids.forEach((p, i) => {
      const part = i === dernier ? reste : Math.round((f.cents * p) / tot);
      if (i !== dernier) reste -= part;
      parts.set(base[i].l.cle, (parts.get(base[i].l.cle) ?? 0) + part);
    });
  }
  const manuels = frais.filter((f) => f.methode === "manuel").reduce((a, f) => a + f.cents, 0);
  const saisisMain = lignes.reduce((a, l) => a + (l.manuelCents ?? 0), 0);
  for (const l of lignes) if (l.manuelCents) parts.set(l.cle, (parts.get(l.cle) ?? 0) + l.manuelCents);
  nonReparti += manuels - saisisMain;
  const out = base.map(({ l, pa }) => {
    const fr = parts.get(l.cle) ?? 0;
    const eco = o.eco ? l.ecoCents ?? 0 : 0;
    const unit = l.qty ? Math.round(pa + fr / l.qty + eco) : pa + eco;
    return { cle: l.cle, productId: l.productId, qty: l.qty, paNetCents: pa, fraisCents: fr, ecoCents: eco, revientUnitCents: unit, revientTotalCents: Math.round(unit * l.qty) };
  });
  return { lignes: out, totalFrais: frais.reduce((a, f) => a + f.cents, 0), nonReparti };
}
