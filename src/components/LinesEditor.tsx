"use client";

import { useState } from "react";
import { useHauteurDispo } from "@/components/useHauteur";
import { Trash2 } from "lucide-react";
import { ArticleCell } from "@/components/ArticleCell";

import { DimSelects } from "@/components/DimSelects";
import { hasDimCrit, matchDims, type DimCrit, type DimInfo, type DimOpts } from "@/lib/dimcrit";

type P = { id: string; name: string; sku: string | null; ean?: string | null; codes?: string[]; costCents: number | null; stock: number | null; dim?: DimInfo };
type L = { key: number; productId: string; qty: string; cost: string; info?: string };
/** Lignes vides de la grille de saisie : on en propose beaucoup d'emblée, et on en rajoute quand la dernière est remplie. */
const vides = (k0: number, n: number): L[] => Array.from({ length: n }, (_, i) => ({ key: k0 + i, productId: "", qty: "", cost: "" }));
const money = (c: number | null) => (c == null ? "" : (c / 100).toFixed(2).replace(".", ","));

/** Lignes d'articles d'une commande ou d'une réception : article, quantité, prix d'achat HT. */
export function LinesEditor({
  products, initial, readOnly = false, qtyLabel = "Quantité", infoLabel, dimOpts,
}: {
  dimOpts?: DimOpts;
  products: P[];
  initial: { productId: string; qty: number; costCents: number | null; info?: string }[];
  readOnly?: boolean;
  qtyLabel?: string;
  infoLabel?: string;
}) {
  const zone = useHauteurDispo<HTMLDivElement>(96);
  const [lines, setLines] = useState<L[]>(() => {
    const l = initial.map((x, i) => ({ key: i, productId: x.productId, qty: x.qty ? String(x.qty).replace(".", ",") : "", cost: money(x.costCents), info: x.info }));
    if (readOnly) return l;
    return [...l, ...vides(l.length, l.length ? 5 : 12)];
  });
  const byId = new Map(products.map((p) => [p.id, p]));
  // Critère de dimension : restreint la liste des articles et permet d'ajouter d'un coup tous ceux qui répondent.
  const [dc, setDc] = useState<DimCrit>({});
  const dimOn = hasDimCrit(dc);
  const offer = dimOn ? products.filter((p) => matchDims(p.dim, dc)) : products;
  const ajouterTous = () => setLines((ls) => {
    const kept = ls.filter((l) => l.productId);
    let k = Math.max(0, ...ls.map((x) => x.key)) + 1;
    const add = offer.filter((p) => !kept.some((l) => l.productId === p.id)).map((p) => ({ key: k++, productId: p.id, qty: "", cost: money(p.costCents) }));
    return [...kept, ...add];
  });
  const set = (key: number, patch: Partial<L>) => setLines((ls) => {
    const next = ls.map((l) => (l.key === key ? { ...l, ...patch } : l));
    return next[next.length - 1]?.productId ? [...next, ...vides(Math.max(0, ...next.map((x) => x.key)) + 1, 5)] : next;
  });
  const plus = (n: number) => setLines((ls) => [...ls, ...vides(Math.max(0, ...ls.map((x) => x.key)) + 1, n)]);
  const total = lines.reduce((s, l) => s + (Number(l.qty.replace(",", ".")) || 0) * (Number(l.cost.replace(",", ".")) || 0), 0);

  return (
    <div className="lines-ed">
      {!readOnly && dimOpts?.actif && (
        <details className="lines-dim-pli" open={dimOn || undefined}>
          <summary>Ajouter par dimension</summary>
          <div className="lines-dim">
          <DimSelects opts={dimOpts} values={dc} idPrefix="ld" onChange={(k, v) => setDc((x) => ({ ...x, [k]: v }))} />
          {dimOn && <button type="button" className="btn btn-sm" onClick={ajouterTous} disabled={!offer.length}>Ajouter les {offer.length} article(s) correspondant(s)</button>}
          </div>
        </details>
      )}
      <div className="grille-scroll" ref={zone}>
      <table className="list grille-saisie">
        <thead>
          <tr><th>Article</th>{infoLabel && <th className="num">{infoLabel}</th>}<th className="num">{qtyLabel}</th><th className="num">Prix d&apos;achat HT (€)</th><th className="num">Montant HT</th>{!readOnly && <th />}</tr>
        </thead>
        <tbody>
          {lines.map((l) => {
            const p = byId.get(l.productId);
            const amount = (Number(l.qty.replace(",", ".")) || 0) * (Number(l.cost.replace(",", ".")) || 0);
            return (
              <tr key={l.key}>
                <td>
                  {readOnly ? (
                    <><input type="hidden" name="line_product" value={l.productId} />{p?.name ?? "Article supprimé"}</>
                  ) : (
                    <><input type="hidden" name="line_product" value={l.productId} />
                    <ArticleCell products={dimOn ? [...offer, ...products.filter((x) => x.id === l.productId && !offer.includes(x))] : products} value={l.productId}
                      onChange={(id) => set(l.key, { productId: id, cost: id ? l.cost || money(byId.get(id)?.costCents ?? null) : "" })} /></>
                  )}
                </td>
                {infoLabel && <td className="num muted">{l.info}</td>}
                <td className="num"><input name="line_qty" inputMode="decimal" value={l.qty} onChange={(e) => set(l.key, { qty: e.target.value })} className="qty-in" /></td>
                <td className="num"><input name="line_cost" inputMode="decimal" value={l.cost} onChange={(e) => set(l.key, { cost: e.target.value })} className="qty-in" /></td>
                <td className="num">{amount ? amount.toFixed(2).replace(".", ",") + " €" : "—"}</td>
                {!readOnly && (
                  <td className="num">
                    <button type="button" className="icon-btn" aria-label="Retirer la ligne" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}><Trash2 size={17} /></button>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
        <tfoot><tr><td colSpan={infoLabel ? 4 : 3} className="num"><b>Total HT</b></td><td className="num"><b>{total.toFixed(2).replace(".", ",")} €</b></td>{!readOnly && <td />}</tr></tfoot>
      </table>
      </div>
      {!readOnly && (
        <div className="grille-actions">
          <button type="button" className="btn btn-sm" onClick={() => plus(10)}>+ 10 lignes</button>
          <span className="muted">{lines.filter((l) => l.productId).length} article(s) saisi(s)</span>
        </div>
      )}
    </div>
  );
}
