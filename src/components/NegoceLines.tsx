"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";

type P = { id: string; name: string; sku: string | null; prixHtCents: number; vatRate: number; stock: number | null };
type L = { key: number; productId: string; name?: string; qty: string; price: string; remise: string; info?: string };
const money = (c: number | null | undefined) => (c == null ? "" : (c / 100).toFixed(2).replace(".", ","));
const n = (v: string) => Number(v.replace(",", ".").replace(/\s/g, "")) || 0;
const fmt = (x: number) => x.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";

/** Lignes d'une pièce de vente négoce : article, quantité, prix unitaire HT, remise %, TVA. */
export function NegoceLines({ products, initial, readOnly = false, infoLabel }: {
  products: P[];
  initial: { productId: string; name?: string; qty: number; priceCents: number; remisePct: number; info?: string }[];
  readOnly?: boolean;
  infoLabel?: string;
}) {
  const [lines, setLines] = useState<L[]>(() => {
    const l = initial.map((x, i) => ({ key: i, productId: x.productId, name: x.name, qty: String(x.qty).replace(".", ","), price: money(x.priceCents), remise: x.remisePct ? String(x.remisePct).replace(".", ",") : "", info: x.info }));
    return readOnly || l.length ? l : [{ key: 0, productId: "", qty: "", price: "", remise: "" }];
  });
  const [q, setQ] = useState("");
  const byId = new Map(products.map((p) => [p.id, p]));
  const set = (key: number, patch: Partial<L>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const ht = (l: L) => n(l.qty) * n(l.price) * (1 - n(l.remise) / 100);
  const parTaux = new Map<number, number>();
  for (const l of lines) { const p = byId.get(l.productId); if (p) parTaux.set(p.vatRate, (parTaux.get(p.vatRate) ?? 0) + ht(l)); }
  const totalHt = [...parTaux.values()].reduce((a, b) => a + b, 0);
  const totalTva = [...parTaux.entries()].reduce((a, [r, b]) => a + (b * r) / 10000, 0);
  const qq = q.trim().toLowerCase();
  const offre = qq ? products.filter((p) => p.name.toLowerCase().includes(qq) || (p.sku ?? "").toLowerCase().includes(qq)) : products;
  const cols = 6 + (infoLabel ? 1 : 0);

  return (
    <div className="lines-ed">
      {!readOnly && (
        <div className="lines-dim">
          <b>Chercher un article</b>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom ou code" aria-label="Chercher un article" style={{ maxWidth: 260 }} />
          {qq && <span className="muted">{offre.length} article(s) proposés dans les listes</span>}
        </div>
      )}
      <table className="list an-liste">
        <thead>
          <tr><th>Article</th>{infoLabel && <th className="num">{infoLabel}</th>}<th className="num">Quantité</th><th className="num">PU HT (€)</th><th className="num">Remise %</th><th className="num">TVA</th><th className="num">Montant HT</th>{!readOnly && <th />}</tr>
        </thead>
        <tbody>
          {lines.map((l) => {
            const p = byId.get(l.productId);
            return (
              <tr key={l.key}>
                <td>
                  {readOnly ? (
                    <><input type="hidden" name="line_product" value={l.productId} />{p?.name ?? l.name ?? "Article supprimé"}</>
                  ) : (
                    <select name="line_product" value={l.productId} aria-label="Article"
                      onChange={(e) => { const np = byId.get(e.target.value); set(l.key, { productId: e.target.value, price: l.price || money(np?.prixHtCents), qty: l.qty || "1" }); }}>
                      <option value="">— Choisir un article —</option>
                      {[...offre, ...(p && !offre.includes(p) ? [p] : [])].map((x) => <option key={x.id} value={x.id}>{x.sku ? `${x.sku} · ` : ""}{x.name}{x.stock != null ? ` (stock ${x.stock})` : ""}</option>)}
                    </select>
                  )}
                </td>
                {infoLabel && <td className="num muted">{l.info}</td>}
                <td className="num"><input name="line_qty" inputMode="decimal" value={l.qty} onChange={(e) => set(l.key, { qty: e.target.value })} className="qty-in" aria-label="Quantité" readOnly={readOnly} /></td>
                <td className="num"><input name="line_price" inputMode="decimal" value={l.price} onChange={(e) => set(l.key, { price: e.target.value })} className="qty-in" aria-label="Prix unitaire HT" readOnly={readOnly} /></td>
                <td className="num"><input name="line_remise" inputMode="decimal" value={l.remise} onChange={(e) => set(l.key, { remise: e.target.value })} className="qty-in" style={{ width: "4.5rem" }} aria-label="Remise %" readOnly={readOnly} /></td>
                <td className="num muted">{p ? `${(p.vatRate / 100).toLocaleString("fr-FR")} %` : ""}</td>
                <td className="num">{ht(l) ? fmt(ht(l)) : "—"}</td>
                {!readOnly && (
                  <td className="num"><button type="button" className="icon-btn" aria-label="Retirer la ligne" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}><Trash2 size={17} /></button></td>
                )}
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr><td colSpan={cols - 1} className="num">Total HT</td><td className="num"><b>{fmt(totalHt)}</b></td>{!readOnly && <td />}</tr>
          <tr><td colSpan={cols - 1} className="num">TVA</td><td className="num">{fmt(totalTva)}</td>{!readOnly && <td />}</tr>
          <tr><td colSpan={cols - 1} className="num"><b>Total TTC</b></td><td className="num"><b>{fmt(totalHt + totalTva)}</b></td>{!readOnly && <td />}</tr>
        </tfoot>
      </table>
      {!readOnly && (
        <button type="button" className="btn" onClick={() => setLines((ls) => [...ls, { key: Math.max(0, ...ls.map((x) => x.key)) + 1, productId: "", qty: "", price: "", remise: "" }])}>+ Ajouter une ligne</button>
      )}
    </div>
  );
}
