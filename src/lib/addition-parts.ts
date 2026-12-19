/**
 * Séparation de l'addition (restauration) : calcul pur, partagé par la caisse, la tablette et le serveur.
 * Une part devient un ticket ordinaire (chaîne NF525 normale) ; la somme des parts égale exactement le total de la table,
 * et chaque ligne est ventilée au centime (la TVA se calcule ensuite ligne par ligne, sans écart d'arrondi).
 */
export type NetLine = { productId: string; name: string; qty: number; totalCents: number; vatRate: number; note?: string; opts?: string };
export type PartLine = { productId: string; name: string; qty: number; totalCents: number; vatRate: number; note?: string; opts?: string };
export type Part = { amountCents: number; lines: PartLine[]; saleId?: string; saleNumber?: number };
export type Plan = { v: 1; mode: "convives" | "egal" | "montants"; base: string; totalCents: number; parts: Part[] };

const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** Répartit un total entier au prorata de poids, au plus fort reste : la somme est exacte. */
export function repartir(total: number, poids: number[]): number[] {
  const W = poids.reduce((s, p) => s + p, 0);
  if (W <= 0 || total <= 0) return poids.map(() => 0);
  const bruts = poids.map((p) => (total * p) / W);
  const res = bruts.map((b) => Math.floor(b));
  let reste = total - res.reduce((s, x) => s + x, 0);
  const ordre = bruts.map((b, i) => ({ i, f: b - Math.floor(b) })).filter((x) => poids[x.i] > 0).sort((a, b) => b.f - a.f || a.i - b.i);
  for (let k = 0; reste > 0 && ordre.length; k++, reste--) res[ordre[k % ordre.length].i] += 1;
  return res;
}

/** Idem avec un plafond par ligne (ce qui reste à répartir sur chaque ligne). */
function repartirPlafonne(total: number, plafonds: number[]): number[] {
  const res = repartir(total, plafonds).map((x, i) => Math.min(x, plafonds[i]));
  let reste = total - res.reduce((s, x) => s + x, 0);
  for (let i = 0; reste > 0 && i < res.length * 2; i++) {
    const j = i % res.length;
    if (res[j] < plafonds[j]) { res[j] += 1; reste -= 1; }
  }
  return res;
}

/** Lignes nettes d'une table : prix × quantité − remise de ligne, puis remise du pied répartie au centime. */
export function lignesNettes(
  lines: { productId: string; quantity: number; discountCents: number; supp?: number; note?: string; opts?: string }[],
  produits: Map<string, { name: string; priceCents: number; vatRate: number }>,
  remisePied: number,
): NetLine[] {
  const bruts = lines.map((l) => {
    const p = produits.get(l.productId);
    return Math.max(0, Math.round(((p?.priceCents ?? 0) + (l.supp ?? 0)) * l.quantity) - (l.discountCents || 0));
  });
  const remises = repartir(Math.min(remisePied || 0, bruts.reduce((s, x) => s + x, 0)), bruts);
  return lines.map((l, i) => {
    const p = produits.get(l.productId);
    return { productId: l.productId, name: p?.name ?? "Article", qty: l.quantity, totalCents: bruts[i] - remises[i], vatRate: p?.vatRate ?? 0, ...(l.note ? { note: l.note } : {}), ...(l.opts ? { opts: l.opts } : {}) };
  });
}

const sommeLignes = (ls: PartLine[]) => ls.reduce((s, l) => s + l.totalCents, 0);

/** Par convive : poids[k][i] = unités (ou parts) de la ligne i pour la part k ; une ligne « partagée » est répartie à parts égales entre ceux qui ont un poids. */
export function partsParLignes(net: NetLine[], poids: number[][], partage: boolean[]): Part[] {
  const n = poids.length;
  const parts: PartLine[][] = Array.from({ length: n }, () => []);
  net.forEach((l, i) => {
    const w = poids.map((p) => Math.max(0, Number(p[i]) || 0));
    const W = w.reduce((s, x) => s + x, 0);
    if (W <= 0) throw new Error(`« ${l.name} » n'est affectée à aucun convive.`);
    if (!partage[i] && Math.abs(W - l.qty) > 1e-9) throw new Error(`« ${l.name} » : ${String(W).replace(".", ",")} affectée(s) sur ${String(l.qty).replace(".", ",")} (partage la ligne ou affecte toutes les unités).`);
    const totaux = repartir(l.totalCents, w);
    const derniere = w.map((x, k) => (x > 0 ? k : -1)).filter((k) => k >= 0).pop()!;
    let deja = 0;
    for (let k = 0; k < n; k++) {
      if (w[k] <= 0) continue;
      const qty = k === derniere ? r3(l.qty - deja) : partage[i] ? r3((l.qty * w[k]) / W) : w[k];
      deja = r3(deja + qty);
      parts[k].push({ productId: l.productId, name: l.name, qty, totalCents: totaux[k], vatRate: l.vatRate, ...(l.note ? { note: l.note } : {}), ...(l.opts ? { opts: l.opts } : {}) });
    }
  });
  return parts.map((ls) => ({ amountCents: sommeLignes(ls), lines: ls }));
}

/** Par montants : les n−1 premières parts ont le montant demandé, la dernière prend le reste (le centime d'écart y va). */
export function partsParMontants(net: NetLine[], montants: number[]): Part[] {
  const T = net.reduce((s, l) => s + l.totalCents, 0);
  if (montants.some((m) => !Number.isInteger(m) || m <= 0)) throw new Error("Chaque part doit avoir un montant positif.");
  if (montants.reduce((s, m) => s + m, 0) !== T) throw new Error("La somme des parts doit égaler le total de la table.");
  const restant = net.map((l) => l.totalCents);
  const restQty = net.map((l) => l.qty);
  const parts: Part[] = [];
  montants.forEach((A, k) => {
    const derniere = k === montants.length - 1;
    const alloc = derniere ? restant.slice() : repartirPlafonne(A, restant);
    const ls: PartLine[] = [];
    net.forEach((l, i) => {
      const t = alloc[i];
      let qty = derniere ? restQty[i] : l.totalCents > 0 ? r3((l.qty * t) / l.totalCents) : k === 0 ? l.qty : 0;
      qty = Math.max(0, Math.min(restQty[i], qty));
      if (t > 0 && qty < 0.001) qty = Math.min(restQty[i], 0.001);
      restant[i] -= t;
      restQty[i] = r3(restQty[i] - qty);
      if (qty > 0) ls.push({ productId: l.productId, name: l.name, qty, totalCents: t, vatRate: l.vatRate, ...(l.note ? { note: l.note } : {}), ...(l.opts ? { opts: l.opts } : {}) });
    });
    parts.push({ amountCents: sommeLignes(ls), lines: ls });
  });
  return parts;
}

/** N parts égales : le centime d'écart va à la dernière part. */
export function montantsEgaux(total: number, n: number): number[] {
  const base = Math.floor(total / n);
  return Array.from({ length: n }, (_, k) => (k === n - 1 ? total - base * (n - 1) : base));
}

/** Montants à partir de pourcentages (en centièmes de % : 3000 = 30 %) ; la dernière part prend le reste. */
export function montantsDepuisPourcents(total: number, pcts: number[]): number[] {
  const m = pcts.slice(0, -1).map((p) => Math.round((total * p) / 10000));
  return [...m, total - m.reduce((s, x) => s + x, 0)];
}

/** Contrôle : la somme des parts égale le total, ligne par ligne (quantités et montants). */
export function controlerParts(net: NetLine[], parts: Part[]): string | null {
  const T = net.reduce((s, l) => s + l.totalCents, 0);
  if (parts.reduce((s, p) => s + p.amountCents, 0) !== T) return "La somme des parts n'égale pas le total de la table.";
  const parArt = new Map<string, { q: number; t: number }>();
  for (const l of net) { const a = parArt.get(l.productId) ?? { q: 0, t: 0 }; a.q = r3(a.q + l.qty); a.t += l.totalCents; parArt.set(l.productId, a); }
  const dans = new Map<string, { q: number; t: number }>();
  for (const p of parts) for (const x of p.lines) { const a = dans.get(x.productId) ?? { q: 0, t: 0 }; a.q = r3(a.q + x.qty); a.t += x.totalCents; dans.set(x.productId, a); }
  for (const [id, a] of parArt) { const b = dans.get(id); if (!b || Math.abs(b.q - a.q) > 0.0015 || b.t !== a.t) return `Écart sur « ${net.find((n) => n.productId === id)?.name} » entre la table et les parts.`; }
  return null;
}

/** TVA par taux d'une liste de lignes (TTC → HT + TVA), calculée ligne par ligne comme au ticket. */
export function tvaParTaux(lignes: { totalCents: number; vatRate: number }[]): { rate: number; ht: number; tva: number; ttc: number }[] {
  const m = new Map<number, { rate: number; ht: number; tva: number; ttc: number }>();
  for (const l of lignes) {
    const tva = Math.round(l.totalCents - l.totalCents / (1 + l.vatRate / 10000));
    const a = m.get(l.vatRate) ?? { rate: l.vatRate, ht: 0, tva: 0, ttc: 0 };
    a.tva += tva; a.ttc += l.totalCents; a.ht += l.totalCents - tva;
    m.set(l.vatRate, a);
  }
  return [...m.values()].sort((a, b) => a.rate - b.rate);
}
