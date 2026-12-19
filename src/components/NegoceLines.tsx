"use client";
import { FUSEAU } from "@/lib/fuseau";

import { FUSEAU } from "@/lib/fuseau";
import { useEffect, useState } from "react";
import { conditionLigne, conditionsDuTiers, resumeGenerales, type ConditionsSaisie } from "@/lib/conditions";
import { useHauteurDispo } from "@/components/useHauteur";
import { Trash2 } from "lucide-react";
import { useMenuLigne } from "@/components/MenuLigne";
import { ArticleCell } from "@/components/ArticleCell";
import { GrilleDimensions } from "@/components/GrilleDimensions";
import type { DimInfo, DimOpts } from "@/lib/dimcrit";
import { navTableur } from "@/components/tableur";
import { useOrdreColonnes } from "@/components/useOrdreColonnes";
import { PiedPiece, type PiedOptions } from "@/components/PiedPiece";

type P = { id: string; name: string; sku: string | null; ean?: string | null; codes?: string[]; prixHtCents: number; vatRate: number; stock: number | null; cl?: { p?: string | null; c?: string | null; f?: string | null }; dim?: DimInfo; gen?: { id: string; sku: string; name: string } };
type L = { key: number; productId: string; name?: string; qty: string; price: string; remise: string; info?: string; auto?: boolean; cond?: string };
const vides = (k0: number, n: number): L[] => Array.from({ length: n }, (_, i) => ({ key: k0 + i, productId: "", qty: "", price: "", remise: "" }));
const money = (c: number | null | undefined) => (c == null ? "" : (c / 100).toFixed(2).replace(".", ","));
const n = (v: string) => Number(v.replace(",", ".").replace(/\s/g, "")) || 0;
const fmt = (x: number) => x.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";

/** Lignes d'une pièce de vente négoce : article, quantité, prix unitaire HT, remise %, TVA. */
export function NegoceLines({ products, initial, readOnly = false, infoLabel, pied, conditions, tiersInput = "n-client", dateInput = "n-date", dimOpts }: {
  dimOpts?: DimOpts;
  pied?: PiedOptions;
  /** Conditions commerciales de vente (prix nets, remises, paliers) appliquées à la saisie, modifiables à la ligne. */
  conditions?: ConditionsSaisie;
  tiersInput?: string;
  dateInput?: string;
  products: P[];
  initial: { productId: string; name?: string; qty: number; priceCents: number; remisePct: number; info?: string }[];
  readOnly?: boolean;
  infoLabel?: string;
}) {
  const zone = useHauteurDispo<HTMLDivElement>(96);
  const col = useOrdreColonnes();
  const [lines, setLines] = useState<L[]>(() => {
    const l = initial.map((x, i) => ({ key: i, productId: x.productId, name: x.name, qty: String(x.qty).replace(".", ","), price: money(x.priceCents), remise: x.remisePct ? String(x.remisePct).replace(".", ",") : "", info: x.info }));
    if (readOnly) return l;
    return [...l, ...vides(l.length, l.length ? 10 : 40)];
  });
  const byId = new Map(products.map((p) => [p.id, p]));
  // Tiers et date de la pièce, lus dans l'en-tête : les conditions suivent le client choisi.
  const [tiers, setTiers] = useState("");
  const [date, setDate] = useState("");
  useEffect(() => {
    if (!conditions) return;
    const lire = () => {
      setTiers(((document.getElementById(tiersInput) as HTMLInputElement | null)?.value ?? "").trim());
      setDate(((document.getElementById(dateInput) as HTMLInputElement | null)?.value ?? "") || new Date().toLocaleDateString("fr-CA", { timeZone: FUSEAU }));
    };
    lire();
    const ev = (e: Event) => { const id = (e.target as HTMLElement | null)?.id; if (id === tiersInput || id === dateInput) lire(); };
    document.addEventListener("input", ev); document.addEventListener("change", ev);
    return () => { document.removeEventListener("input", ev); document.removeEventListener("change", ev); };
  }, [conditions, tiersInput, dateInput]);
  const applicables = conditions && tiers ? conditionsDuTiers(conditions, tiers, date) : [];
  const avecCondition = (l: L): L => {
    const p = byId.get(l.productId);
    if (!p || !conditions) return l;
    const r = conditionLigne(applicables, { id: p.id, parentId: p.cl?.p, categoryId: p.cl?.c, famille: p.cl?.f }, n(l.qty) || 1, p.prixHtCents);
    if (!r) return { ...l, price: money(p.prixHtCents), remise: "", auto: true, cond: undefined };
    return { ...l, price: money(r.prixCents), remise: r.remisePct ? String(r.remisePct).replace(".", ",") : "", auto: true, cond: r.libelles.join(" + ") };
  };
  // Client ou date changés : les lignes dont le prix vient des conditions sont recalculées (pas celles modifiées à la main).
  const cleConds = `${tiers}|${date}`;
  useEffect(() => {
    if (!conditions || readOnly) return;
    setLines((ls) => ls.map((l) => (l.auto ? avecCondition(l) : l)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleConds]);
  // Grille d'un article générique (GYL 12 déc.) : une ligne par case remplie.
  const [grille, setGrille] = useState<{ id: string; sku: string; name: string } | null>(null);
  const insererGrille = (qtys: Record<string, string>) => {
    setLines((ls) => {
      let k = Math.max(0, ...ls.map((x) => x.key)) + 1;
      const kept = ls.filter((l) => l.productId).map((l) => ({ ...l }));
      for (const [id, v] of Object.entries(qtys)) {
        const q = n(v); if (!q) continue;
        const ex = kept.find((l) => l.productId === id);
        if (ex) ex.qty = String(n(ex.qty) + q).replace(".", ",");
        else kept.push(avecCondition({ key: k++, productId: id, qty: String(q).replace(".", ","), price: money(byId.get(id)?.prixHtCents), remise: "", auto: true }));
      }
      return [...kept, ...vides(k, 10)];
    });
    setGrille(null);
  };
  const insererIds = (ids: string[]) => setLines((ls) => {
    let k = Math.max(0, ...ls.map((x) => x.key)) + 1;
    const kept = ls.filter((l) => l.productId);
    const add = ids.filter((id) => !kept.some((l) => l.productId === id)).map((id) => avecCondition({ key: k++, productId: id, qty: "1", price: money(byId.get(id)?.prixHtCents), remise: "", auto: true }));
    return [...kept, ...add, ...vides(k, 10)];
  });
  const set = (key: number, patch: Partial<L>) => setLines((ls) => {
    const next = ls.map((l) => (l.key === key ? { ...l, ...patch } : l));
    return next[next.length - 1]?.productId ? [...next, ...vides(Math.max(0, ...next.map((x) => x.key)) + 1, 5)] : next;
  });
  const cleSuivante = (ls: L[]) => Math.max(0, ...ls.map((x) => x.key)) + 1;
  const { ouvrir, menu } = useMenuLigne(!readOnly, {
    inserer: (i, apres) => setLines((ls) => { const at = apres ? i + 1 : i; return [...ls.slice(0, at), ...vides(cleSuivante(ls), 1), ...ls.slice(at)]; }),
    supprimer: (i) => setLines((ls) => { const r = ls.filter((_, j) => j !== i); return r.length ? r : vides(cleSuivante(ls), 5); }),
    dupliquer: (i) => setLines((ls) => [...ls.slice(0, i + 1), { ...ls[i], key: cleSuivante(ls) }, ...ls.slice(i + 1)]),
  });
  const plus = (k: number) => setLines((ls) => [...ls, ...vides(Math.max(0, ...ls.map((x) => x.key)) + 1, k)]);
  const ht = (l: L) => n(l.qty) * n(l.price) * (1 - n(l.remise) / 100);
  const parTaux = new Map<number, number>();
  for (const l of lines) { const p = byId.get(l.productId); if (p) parTaux.set(p.vatRate, (parTaux.get(p.vatRate) ?? 0) + ht(l)); }
  const totalHt = [...parTaux.values()].reduce((a, b) => a + b, 0);
  const totalTva = [...parTaux.entries()].reduce((a, [r, b]) => a + (b * r) / 10000, 0);
  const offre = products;
  const cols = 8 + (infoLabel ? 1 : 0);

  const generales = conditions && tiers ? resumeGenerales(conditions.generales[tiers]) : "";
  return (
    <div className="lines-ed">
      {menu}
      {grille && dimOpts && (
        <GrilleDimensions titre={`${grille.sku} · ${grille.name}`} noms={dimOpts.noms} ordre={dimOpts.vals}
          enfants={products.filter((p) => p.gen?.id === grille.id && p.dim).map((p) => ({ id: p.id, dimVals: p.dim!.dimVals, stock: p.stock, pa: money(p.prixHtCents) }))}
          onValider={insererGrille} onFermer={() => setGrille(null)} />
      )}
      {generales && <p className="cond-info">Conditions : {generales}</p>}
      <div className="grille-scroll" ref={zone}>
      <table className="list an-liste grille-saisie tableur" ref={col.ref} onKeyDown={navTableur}>
        <thead>
          <tr><th className="tb-ind">{col.perso && <button type="button" className="col-reset" onClick={col.retablir} title="Ordre des colonnes par défaut" aria-label="Ordre des colonnes par défaut">↺</button>}</th><th className="tb-code">Code article</th><th>Description</th>{infoLabel && <th className="num">{infoLabel}</th>}<th className="num">Quantité</th><th className="num">PV HT</th><th className="num">% Remise</th><th className="num">Montant net HT</th><th className="num">TVA</th>{!readOnly && <th className="tb-del" />}</tr>
        </thead>
        <tbody>
          {lines.map((l, idx) => {
            const p = byId.get(l.productId);
            return (
              <tr key={l.key} onContextMenu={(e) => ouvrir(e, idx)}>
                <td className="tb-ind">{idx + 1}</td>
                <td className="tb-code">
                  {readOnly ? (
                    <><input type="hidden" name="line_product" value={l.productId} />{p ? p.sku || p.ean || "" : ""}</>
                  ) : (
                    <><input type="hidden" name="line_product" value={l.productId} />
                    <ArticleCell code dimOpts={dimOpts} onGenerique={dimOpts ? setGrille : undefined} onSelection={insererIds} autoFocus={idx === 0 && !initial.length} products={[...offre, ...(p && !offre.includes(p) ? [p] : [])]} value={l.productId}
                      onChange={(id, parCode) => { const autre = id && parCode ? lines.find((x) => x.productId === id && x.key !== l.key) : undefined; if (autre) { set(autre.key, { qty: String(n(autre.qty) + 1).replace(".", ",") }); return false; } const np = byId.get(id); const base = { ...l, productId: id, price: id ? l.price || money(np?.prixHtCents) : "", qty: id ? l.qty || "1" : l.qty }; set(l.key, id && conditions && (!l.productId || l.auto || !l.price) ? avecCondition({ ...base, price: "" }) : base); }} /></>
                  )}
                </td>
                <td className="tb-desc">{l.productId ? p?.name ?? l.name ?? "Article supprimé" : ""}</td>
                {infoLabel && <td className="num muted">{l.info}</td>}
                <td className="num"><input name="line_qty" inputMode="decimal" value={l.qty} onChange={(e) => set(l.key, l.auto ? avecCondition({ ...l, qty: e.target.value }) : { qty: e.target.value })} className="qty-in" aria-label="Quantité" readOnly={readOnly} /></td>
                <td className="num"><input name="line_price" inputMode="decimal" value={l.price} onChange={(e) => set(l.key, { price: e.target.value, auto: false, cond: undefined })} className="qty-in" aria-label="Prix unitaire HT" readOnly={readOnly} /></td>
                <td className={`num${l.cond ? " cond-auto" : ""}`} title={l.cond ? `Condition : ${l.cond}` : undefined}><input name="line_remise" inputMode="decimal" value={l.remise} onChange={(e) => set(l.key, { remise: e.target.value, auto: false, cond: undefined })} className="qty-in" aria-label="Remise %" readOnly={readOnly} /></td>
                <td className="num">{ht(l) ? fmt(ht(l)) : ""}</td>
                <td className="num muted">{p ? `${(p.vatRate / 100).toLocaleString("fr-FR")} %` : ""}</td>
                {!readOnly && (
                  <td className="num tb-del">{l.productId && <button type="button" className="icon-btn" aria-label="Retirer la ligne" tabIndex={-1} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}><Trash2 size={14} /></button>}</td>
                )}
              </tr>
            );
          })}
        </tbody>
        {!pied && <tfoot>
          <tr><td colSpan={cols - 2} className="num">Total HT</td><td className="num"><b>{fmt(totalHt)}</b></td><td />{!readOnly && <td />}</tr>
          <tr><td colSpan={cols - 2} className="num">TVA</td><td className="num">{fmt(totalTva)}</td><td />{!readOnly && <td />}</tr>
          <tr><td colSpan={cols - 2} className="num"><b>Total TTC</b></td><td className="num"><b>{fmt(totalHt + totalTva)}</b></td><td />{!readOnly && <td />}</tr>
        </tfoot>}
      </table>
      </div>
      {pied && <PiedPiece bases={[...parTaux.entries()].map(([t, b]) => [t, Math.round(b * 100)] as [number, number])} opts={pied} readOnly={readOnly} />}
      {!readOnly && !pied && (
        <div className="grille-actions">
          <button type="button" className="btn btn-sm" onClick={() => plus(10)}>+ 10 lignes</button>
          <span className="muted">{lines.filter((l) => l.productId).length} article(s) saisi(s)</span>
        </div>
      )}
    </div>
  );
}
