"use client";
import { FUSEAU } from "@/lib/fuseau";

import { FUSEAU } from "@/lib/fuseau";
import { useEffect, useState } from "react";
import { useHauteurDispo } from "@/components/useHauteur";
import { Trash2 } from "lucide-react";
import { ArticleCell } from "@/components/ArticleCell";
import { navTableur } from "@/components/tableur";
import { useMenuLigne } from "@/components/MenuLigne";
import { useOrdreColonnes } from "@/components/useOrdreColonnes";
import { PiedPiece, type PiedOptions } from "@/components/PiedPiece";

import { GrilleDimensions } from "@/components/GrilleDimensions";
import { DimSelects } from "@/components/DimSelects";
import { conditionLigne, conditionsDuTiers, resumeGenerales, type ConditionsSaisie } from "@/lib/conditions";
import { hasDimCrit, matchDims, type DimCrit, type DimInfo, type DimOpts } from "@/lib/dimcrit";

type P = { id: string; name: string; sku: string | null; ean?: string | null; codes?: string[]; costCents: number | null; vatRate?: number; stock: number | null; dim?: DimInfo; ecoCents?: number | null; four?: Record<string, { pa: number | null; ref: string }>; cl?: { p?: string | null; c?: string | null; f?: string | null }; gen?: { id: string; sku: string; name: string } };
type L = { key: number; productId: string; qty: string; cost: string; info?: string; eco?: string; auto?: boolean; cond?: string };
/** Lignes vides de la grille de saisie : on en propose beaucoup d'emblée, et on en rajoute quand la dernière est remplie. */
const vides = (k0: number, n: number): L[] => Array.from({ length: n }, (_, i) => ({ key: k0 + i, productId: "", qty: "", cost: "" }));
const money = (c: number | null) => (c == null ? "" : (c / 100).toFixed(2).replace(".", ","));

/** Lignes d'articles d'une commande ou d'une réception : article, quantité, prix d'achat HT. */
export function LinesEditor({
  products, initial, readOnly = false, qtyLabel = "Quantité", infoLabel, dimOpts, pied, conditions, sansPrix = false,
}: {
  /** Aucun prix d'achat : colonnes et totaux masqués (front office). Les prix ne doivent pas non plus figurer dans les articles transmis. */
  sansPrix?: boolean;
  pied?: PiedOptions;
  /** Conditions d'achat du fournisseur de la pièce (champ « supplier », par nom) : PA net proposé, modifiable à la ligne. */
  conditions?: ConditionsSaisie;
  dimOpts?: DimOpts;
  products: P[];
  initial: { productId: string; qty: number; costCents: number | null; info?: string; ecoCents?: number | null }[];
  readOnly?: boolean;
  qtyLabel?: string;
  infoLabel?: string;
}) {
  const zone = useHauteurDispo<HTMLDivElement>(96);
  const col = useOrdreColonnes();
  // Éco-participation à la ligne (GYL 9 déc.) : colonne affichée si la nature de pièce l'active ; montant unitaire repris de la fiche article.
  const ecoCol = !!pied?.zones?.eco.actif && !!pied.zones.eco.ligne;
  const [lines, setLines] = useState<L[]>(() => {
    const l = initial.map((x, i) => ({ key: i, productId: x.productId, qty: x.qty ? String(x.qty).replace(".", ",") : "", cost: money(x.costCents), info: x.info, eco: x.ecoCents ? money(x.ecoCents) : "" }));
    if (readOnly) return l;
    return [...l, ...vides(l.length, l.length ? 10 : 40)];
  });
  const byId = new Map(products.map((p) => [p.id, p]));
  // Référencement : le fournisseur de la pièce (champ « supplier » de l'en-tête) donne son prix d'achat et sa référence.
  const [fp, setFp] = useState("");
  useEffect(() => {
    const lire = () => setFp(((document.getElementById("supplier") as HTMLInputElement | null)?.value ?? "").trim());
    lire();
    const ev = (e: Event) => { if ((e.target as HTMLElement | null)?.id === "supplier") lire(); };
    document.addEventListener("input", ev); document.addEventListener("change", ev);
    return () => { document.removeEventListener("input", ev); document.removeEventListener("change", ev); };
  }, []);
  const fournPiece = () => fp;
  const fournId = conditions?.noms?.[fp.toLowerCase()] ?? "";
  const applicables = conditions && fournId ? conditionsDuTiers(conditions, fournId, new Date().toLocaleDateString("fr-CA", { timeZone: FUSEAU })) : [];
  const avecCondition = (l: L): L => {
    const p = byId.get(l.productId);
    if (!p || !conditions) return l;
    const base = paFourn(p);
    if (base == null) return l;
    const r = conditionLigne(applicables, { id: p.id, parentId: p.cl?.p, categoryId: p.cl?.c, famille: p.cl?.f }, Number(l.qty.replace(",", ".")) || 1, base);
    if (!r) return { ...l, cost: money(base), auto: true, cond: undefined };
    return { ...l, cost: money(Math.round(r.prixCents * (1 - r.remisePct / 100))), auto: true, cond: r.libelles.join(" + ") };
  };
  useEffect(() => {
    if (!conditions || readOnly) return;
    setLines((ls) => ls.map((l) => (l.auto ? avecCondition(l) : l)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fournId]);
  const paFourn = (p?: P) => { if (!p) return null; const t = p.four?.[fournPiece()]; return t?.pa ?? p.costCents; };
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
  // Grille d'un article générique : une ligne par case remplie (GYL 12 déc.).
  const [grille, setGrille] = useState<{ id: string; sku: string; name: string } | null>(null);
  const insererGrille = (qtys: Record<string, string>) => {
    setLines((ls) => {
      let k = Math.max(0, ...ls.map((x) => x.key)) + 1;
      const kept = ls.filter((l) => l.productId).map((l) => ({ ...l }));
      for (const [id, v] of Object.entries(qtys)) {
        const q = Number(v.replace(",", ".")) || 0; if (!q) continue;
        const ex = kept.find((l) => l.productId === id);
        if (ex) ex.qty = String((Number(ex.qty.replace(",", ".")) || 0) + q).replace(".", ",");
        else kept.push(avecCondition({ key: k++, productId: id, qty: String(q).replace(".", ","), cost: money(paFourn(byId.get(id))), eco: money(byId.get(id)?.ecoCents ?? null), auto: true }));
      }
      return [...kept, ...vides(k, 10)];
    });
    setGrille(null);
  };
  const insererIds = (ids: string[]) => setLines((ls) => {
    let k = Math.max(0, ...ls.map((x) => x.key)) + 1;
    const kept = ls.filter((l) => l.productId);
    const add = ids.filter((id) => !kept.some((l) => l.productId === id)).map((id) => avecCondition({ key: k++, productId: id, qty: "", cost: money(paFourn(byId.get(id))), eco: money(byId.get(id)?.ecoCents ?? null), auto: true }));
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
  const plus = (n: number) => setLines((ls) => [...ls, ...vides(Math.max(0, ...ls.map((x) => x.key)) + 1, n)]);
  const bases = new Map<number, number>();
  for (const l of lines) { const p = byId.get(l.productId); if (!p) continue; const m = Math.round((Number(l.qty.replace(",", ".")) || 0) * (Number(l.cost.replace(",", ".")) || 0) * 100); bases.set(p.vatRate ?? 2000, (bases.get(p.vatRate ?? 2000) ?? 0) + m); }
  const ecoLigne = (l: L) => Math.round((Number(l.qty.replace(",", ".")) || 0) * (Number((l.eco ?? "").replace(",", ".")) || 0) * 100);
  const ecoTotal = ecoCol ? lines.reduce((s, l) => s + (l.productId ? ecoLigne(l) : 0), 0) : 0;
  const total = lines.reduce((s, l) => s + (Number(l.qty.replace(",", ".")) || 0) * (Number(l.cost.replace(",", ".")) || 0), 0);

  const generales = conditions && fournId ? resumeGenerales(conditions.generales[fournId]) : "";
  return (
    <div className="lines-ed">
      {menu}
      {grille && dimOpts && (
        <GrilleDimensions titre={`${grille.sku} · ${grille.name}`} noms={dimOpts.noms} ordre={dimOpts.vals}
          enfants={products.filter((p) => p.gen?.id === grille.id && p.dim).map((p) => ({ id: p.id, dimVals: p.dim!.dimVals, stock: p.stock, pa: money(paFourn(p)) }))}
          onValider={insererGrille} onFermer={() => setGrille(null)} />
      )}
      {generales && <p className="cond-info">Conditions : {generales}</p>}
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
      <table className="list grille-saisie tableur" ref={col.ref} onKeyDown={navTableur}>
        <thead>
          <tr><th className="tb-ind">{col.perso && <button type="button" className="col-reset" onClick={col.retablir} title="Ordre des colonnes par défaut" aria-label="Ordre des colonnes par défaut">↺</button>}</th><th className="tb-code">Code article</th><th>Description</th>{infoLabel && <th className="num">{infoLabel}</th>}<th className="num">{qtyLabel}</th>{!sansPrix && <th className="num">PA HT</th>}{ecoCol && <><th className="num" title="Éco-participation unitaire HT">Éco unit.</th><th className="num">Éco total</th></>}{!sansPrix && <th className="num">Montant HT</th>}{!readOnly && <th className="tb-del" />}</tr>
        </thead>
        <tbody>
          {lines.map((l, idx) => {
            const p = byId.get(l.productId);
            const amount = (Number(l.qty.replace(",", ".")) || 0) * (Number(l.cost.replace(",", ".")) || 0);
            return (
              <tr key={l.key} onContextMenu={(e) => ouvrir(e, idx)}>
                <td className="tb-ind">{idx + 1}</td>
                <td className="tb-code">
                  {readOnly ? (
                    <><input type="hidden" name="line_product" value={l.productId} />{p ? p.sku || p.ean || "" : ""}</>
                  ) : (
                    <><input type="hidden" name="line_product" value={l.productId} />
                    <ArticleCell code dimOpts={dimOpts} onGenerique={dimOpts ? setGrille : undefined} onSelection={insererIds} autoFocus={idx === 0 && !initial.length} products={dimOn ? [...offer, ...products.filter((x) => x.id === l.productId && !offer.includes(x))] : products} value={l.productId}
                      onChange={(id, parCode) => { const autre = id && parCode ? lines.find((x) => x.productId === id && x.key !== l.key && x.qty) : undefined; if (autre) { set(autre.key, { qty: String((Number(autre.qty.replace(",", ".")) || 0) + 1).replace(".", ",") }); return false; } const base = { ...l, productId: id, cost: id ? l.cost || money(paFourn(byId.get(id))) : "", eco: id ? l.eco || money(byId.get(id)?.ecoCents ?? null) : "" }; set(l.key, id && conditions && (!l.productId || l.auto || !l.cost) ? avecCondition(base) : base); }} /></>
                  )}
                </td>
                <td className="tb-desc">{l.productId ? p?.name ?? "Article supprimé" : ""}{p?.four?.[fournPiece()]?.ref ? <small className="muted"> · Réf. {p.four[fournPiece()].ref}</small> : null}</td>
                {infoLabel && <td className="num muted">{l.info}</td>}
                <td className="num"><input name="line_qty" inputMode="decimal" value={l.qty} onChange={(e) => set(l.key, l.auto ? avecCondition({ ...l, qty: e.target.value }) : { qty: e.target.value })} className="qty-in" /></td>
                {sansPrix ? null : <td className={`num${l.cond ? " cond-auto" : ""}`} title={l.cond ? `Condition : ${l.cond}` : undefined}><input name="line_cost" inputMode="decimal" value={l.cost} onChange={(e) => set(l.key, { cost: e.target.value, auto: false, cond: undefined })} className="qty-in" /></td>}
                {ecoCol && (
                  <>
                    <td className="num"><input name="line_eco" inputMode="decimal" value={l.eco ?? ""} onChange={(e) => set(l.key, { eco: e.target.value })} className="qty-in" aria-label="Éco-participation unitaire" /></td>
                    <td className="num muted">{ecoLigne(l) ? (ecoLigne(l) / 100).toFixed(2).replace(".", ",") : ""}</td>
                  </>
                )}
                {!sansPrix && <td className="num">{amount ? amount.toFixed(2).replace(".", ",") + " €" : ""}</td>}
                {!readOnly && (
                  <td className="num tb-del">
                    {l.productId && <button type="button" className="icon-btn" aria-label="Retirer la ligne" tabIndex={-1} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}><Trash2 size={14} /></button>}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
        {!pied && !sansPrix && <tfoot><tr><td colSpan={(infoLabel ? 6 : 5) + (ecoCol ? 2 : 0)} className="num"><b>Total HT</b></td><td className="num"><b>{total.toFixed(2).replace(".", ",")} €</b></td>{!readOnly && <td />}</tr></tfoot>}
      </table>
      </div>
      {pied && !sansPrix && <PiedPiece bases={[...bases.entries()]} opts={pied} readOnly={readOnly} ecoLignes={ecoTotal} />}
      {!readOnly && !pied && (
        <div className="grille-actions">
          <button type="button" className="btn btn-sm" onClick={() => plus(10)}>+ 10 lignes</button>
          <span className="muted">{lines.filter((l) => l.productId).length} article(s) saisi(s)</span>
        </div>
      )}
    </div>
  );
}
