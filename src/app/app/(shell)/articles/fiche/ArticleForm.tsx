"use client";

import { RecetteEditor } from "./RecetteEditor";
import { useEffect, useMemo, useState, useTransition } from "react";
import { FicheWindow } from "@/components/FicheWindow";
import { Plus, Trash2, X } from "lucide-react";
import { codesLibres, lireReferences, type Reference } from "@/lib/referencement";
import { ajouterValeursGrille, creerFournisseur, creerGrille, creerMasque, creerSousFamille, creerValeurListe } from "../listes-actions";
import type { SousFamilleChoix } from "@/lib/societe";
import { ALERTE_COMBINAISONS, MAX_COMBINAISONS } from "@/lib/societe";
import { lireChoix, lireGroupes, type Choix } from "@/lib/groupes-options";
import type { CustomField } from "@/lib/metiers";
import { CustomFieldInputs } from "@/components/CustomFieldInputs";
import { ARRONDIS, BARCODE_TYPES, CASES, NATURES, eanInterne, eanValide, htFromTtc, marge, prixCalcule, type ArticleProfile } from "@/lib/articles";

type Listes = Record<"rayons" | "familles" | "saisons" | "marques" | "collections" | "divisions" | "tailles" | "couleurs" | "etiquettes" | "tarifs" | "unites" | "valeursOptions", string[]>;
export type ArticleData = {
  id: string;
  sku: string;
  name: string;
  type: string;
  categoryId: string;
  priceCents: number;
  costCents: number | null;
  vatRate: number;
  stock: number | null;
  active: boolean;
  profile: ArticleProfile;
  attributes: Record<string, unknown>;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
};
export type Variante = { id: string; values: string[]; sku: string; ean: string; autres: string; prix: string; pa: string; pr: string; stock: number | null; active: boolean };
export type DimConf = { actif: boolean; nb: number; noms: string[] };
export type GrilleConf = { code: string; label: string; dim: number; values: string[] };
type AxeSel = { dim: number; grille: string; values: string[] };
export type ArticleStats = { qty: number; totalCents: number; last: string; tickets: number } | null;

const eur = (c: number | null | undefined) => (c == null ? "" : (c / 100).toFixed(2).replace(".", ","));
const parse = (v: string) => {
  const n = Number(v.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) && v.trim() !== "" ? Math.round(n * 100) : null;
};
const pct = (n: number | null) => (n == null ? "—" : `${n.toFixed(1).replace(".", ",")} %`);
const str = (p: ArticleProfile, k: string) => (p[k] == null ? "" : String(p[k]));

type GrpEd = { partage?: string; nom: string; choix: Choix[]; min: number; max: number; poste?: string; temps?: number };
const eurS = (c: number) => (c / 100).toFixed(2).replace(".", ",");
function GroupesEditeur({ initial, partages, valeurs, canCreate }: { initial: unknown; partages: string[]; valeurs: string[]; canCreate: boolean }) {
  const [g, setG] = useState<GrpEd[]>(() => {
    let v: unknown = initial; if (typeof v === "string") { try { v = JSON.parse(v); } catch { v = []; } }
    return (Array.isArray(v) ? v : []).flatMap((x: Record<string, unknown>): GrpEd[] => {
      if (typeof x?.partage === "string") return [{ partage: x.partage, nom: x.partage, choix: [], min: 1, max: 1 }];
      const [n] = lireGroupes([x]); return n ? [{ nom: n.nom, choix: n.choix, min: n.min, max: n.max, poste: n.poste, temps: n.temps }] : [];
    });
  });
  // Valeurs de la liste « Valeurs des groupes d'options » (Administration › Listes de choix) : choisies dans une liste déroulante.
  const [biblio, setBiblio] = useState<Choix[]>(() => valeurs.flatMap((x) => lireChoix(x)));
  const [nouv, setNouv] = useState<Record<number, string>>({});
  const [err, setErr] = useState("");
  const maj = (i: number, patch: Partial<GrpEd>) => setG((x) => x.map((y, j) => (j === i ? { ...y, ...patch } : y)));
  const ajoute = (i: number, c: Choix) => setG((x) => x.map((y, j) => (j === i && !y.choix.some((z) => z.nom === c.nom) ? { ...y, choix: [...y.choix, c], max: Math.max(y.max, 1) } : y)));
  const json = JSON.stringify(g.map((x) => (x.partage ? { partage: x.partage } : { nom: x.nom, choix: x.choix, min: x.min, max: x.max, poste: x.poste || undefined, temps: x.temps || undefined })));
  const nb = (v: number, f: (n: number) => void, label: string) => <input type="number" min={0} max={30} aria-label={label} title={label} style={{ width: 54 }} value={v} onChange={(e) => f(Math.max(0, Number(e.target.value) || 0))} />;
  async function creer(i: number) {
    const t = (nouv[i] ?? "").trim(); if (!t) return;
    setErr("");
    const c = lireChoix(t)[0]; if (!c) return;
    if (!biblio.some((b) => b.nom === c.nom)) {
      const r = await creerValeurListe("valeursOptions", "", t);
      if (!r.ok) { setErr(r.error); return; }
      setBiblio((b) => [...b, c]);
    }
    ajoute(i, c); setNouv((n) => ({ ...n, [i]: "" }));
  }
  return (
    <div className="wide grp-ed" style={{ gridColumn: "1 / -1" }}>
      <input type="hidden" name="groupesOptions" value={json} />
      {g.map((x, i) => (
        <div key={i} className="grp-ed-b">
          <div className="grp-ed-l">
            {x.partage ? <span className="grp-part"><b>{x.partage}</b> · groupe partagé (Administration › Articles)</span> : (<>
              <input aria-label="Nom du groupe" placeholder="Cuisson" value={x.nom} onChange={(e) => maj(i, { nom: e.target.value })} />
              <select aria-label="Ajouter une valeur" value="" onChange={(e) => { const c = biblio.find((b) => b.nom === e.target.value); if (c) ajoute(i, c); }}>
                <option value="">+ Valeur…</option>
                {biblio.filter((b) => !x.choix.some((z) => z.nom === b.nom)).map((b) => <option key={b.nom} value={b.nom}>{b.nom}{b.supp ? ` (+${eurS(b.supp)} €)` : ""}</option>)}
              </select>
              <label>Min {nb(x.min, (n) => maj(i, { min: n, max: Math.max(x.max, n) }), "Nombre minimal de choix (0 = facultatif)")}</label>
              <label>Max {nb(x.max, (n) => maj(i, { max: Math.max(1, n), min: Math.min(x.min, Math.max(1, n)) }), "Nombre maximal de choix")}</label>
              <select aria-label="Imprimé sur" title="Poste de préparation (imprimante) où ce groupe s'imprime" value={x.poste ?? ""} onChange={(e) => maj(i, { poste: e.target.value })}>
                <option value="">Poste de l&apos;article</option><option value="Cuisine">Cuisine</option><option value="Bar">Bar</option>
              </select>
              <select aria-label="Temps de la formule" title="Formule en plusieurs temps : le groupe part en cuisine avec son service (1 entrée, 2 plat, 3 dessert)" value={x.temps ?? ""} onChange={(e) => maj(i, { temps: Number(e.target.value) || undefined })}>
                <option value="">Avec la commande</option><option value="1">Temps 1</option><option value="2">Temps 2</option><option value="3">Temps 3</option><option value="4">Temps 4</option>
              </select>
            </>)}
            <button type="button" className="btn" onClick={() => setG((y) => [...y.slice(0, i), ...y.slice(i + 1)])}>Retirer</button>
            <button type="button" className="btn" disabled={i === 0} onClick={() => setG((y) => { const c = [...y]; [c[i - 1], c[i]] = [c[i], c[i - 1]]; return c; })}>↑</button>
          </div>
          {!x.partage && (
            <div className="grp-puces">
              {x.choix.map((c) => (
                <span key={c.nom} className="grp-puce">{c.nom}
                  <input aria-label={`Supplément de ${c.nom} en euros`} title="Supplément (€)" inputMode="decimal" value={c.supp ? eurS(c.supp) : ""} placeholder="+0" onChange={(e) => { const v = Math.max(0, Math.round(Number(e.target.value.replace(",", ".")) * 100) || 0); maj(i, { choix: x.choix.map((z) => (z.nom === c.nom ? { ...z, supp: v } : z)) }); }} />
                  <button type="button" aria-label={`Retirer ${c.nom}`} onClick={() => maj(i, { choix: x.choix.filter((z) => z.nom !== c.nom) })}>×</button>
                </span>
              ))}
              {canCreate && <span className="grp-nouv"><input aria-label="Nouvelle valeur" placeholder="Nouvelle valeur (ex. Frites +1,50)" value={nouv[i] ?? ""} onChange={(e) => setNouv((n) => ({ ...n, [i]: e.target.value }))} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void creer(i); } }} /><button type="button" className="btn" onClick={() => void creer(i)}>Créer</button></span>}
            </div>
          )}
        </div>
      ))}
      {err && <small style={{ color: "var(--danger, #b91c1c)" }}>{err}</small>}
      <div className="grp-ed-add">
        <button type="button" className="btn" onClick={() => setG((y) => [...y, { nom: "", choix: [], min: 1, max: 1 }])}>+ Ajouter un groupe</button>
        {partages.filter((n) => !g.some((x) => x.partage === n)).length > 0 && (
          <select aria-label="Ajouter un groupe partagé" value="" onChange={(e) => e.target.value && setG((y) => [...y, { partage: e.target.value, nom: e.target.value, choix: [], min: 1, max: 1 }])}>
            <option value="">+ Groupe partagé…</option>
            {partages.filter((n) => !g.some((x) => x.partage === n)).map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        )}
      </div>
    </div>
  );
}
function T({ p, n, l, type, wide, ph }: { p: ArticleProfile; n: string; l: string; type?: string; wide?: boolean; ph?: string }) {
  return (
    <div className={`field ${wide ? "wide" : ""}`}>
      <label htmlFor={`a-${n}`}>{l}</label>
      <input id={`a-${n}`} name={n} type={type} defaultValue={str(p, n)} placeholder={ph} />
    </div>
  );
}
function S({ p, n, l, opts, v, none = "<< Aucun >>" }: { p: ArticleProfile; n: string; l: string; opts: string[]; v?: string; none?: string }) {
  const cur = v ?? str(p, n);
  const all = cur && !opts.includes(cur) ? [cur, ...opts] : opts;
  return (
    <div className="field">
      <label htmlFor={`a-${n}`}>{l}</label>
      <select id={`a-${n}`} name={n} defaultValue={cur}>
        <option value="">{none}</option>
        {all.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </div>
  );
}
/** Liste de choix avec bouton « + » de création rapide. */
function LS({ n, l, opts, value, onChange, onAdd, canAdd, addOff = false, addTitle }: { n: string; l: string; opts: string[]; value: string; onChange: (v: string) => void; onAdd: () => void; canAdd: boolean; addOff?: boolean; addTitle?: string }) {
  const all = value && !opts.includes(value) ? [value, ...opts] : opts;
  return (
    <div className="field">
      <label htmlFor={`a-${n}`}>{l}</label>
      <div className="af-inline">
        <select id={`a-${n}`} name={n} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">{"<< Aucun >>"}</option>
          {all.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
        {canAdd && <button type="button" className="af-plus" onClick={onAdd} disabled={addOff} aria-label={`Créer : ${l.toLowerCase()}`} title={addTitle ?? `Créer : ${l.toLowerCase()}`}><Plus size={18} /></button>}
      </div>
    </div>
  );
}

type Quick = { kind: "liste"; key: "rayons" | "familles" | "saisons" | "marques" | "collections"; field: string; label: string } | { kind: "sousFamille"; famille: string } | { kind: "fournisseur" };

/** Petite fenêtre de création rapide : n'envoie pas le formulaire de la fiche, la saisie en cours est conservée. */
function QuickAdd({ q, onClose, onCreated }: { q: Quick; onClose: () => void; onCreated: (v: string) => void }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState("");
  const [d, setD] = useState({ code: "", libelle: "", name: "", contact: "", email: "", phone: "", delai: "" });
  const set = (k: keyof typeof d) => (e: React.ChangeEvent<HTMLInputElement>) => setD({ ...d, [k]: e.target.value });
  const submit = () => {
    setErr("");
    start(async () => {
      const r = q.kind === "liste" ? await creerValeurListe(q.key, d.code, d.libelle)
        : q.kind === "sousFamille" ? await creerSousFamille(q.famille, d.code, d.libelle)
        : await creerFournisseur({ code: d.code, name: d.name, contact: d.contact, email: d.email, phone: d.phone, delai: d.delai });
      if (r.ok) onCreated(r.value);
      else setErr(r.error);
    });
  };
  const title = q.kind === "liste" ? `Nouveau : ${q.label.toLowerCase()}` : q.kind === "sousFamille" ? `Nouvelle sous-famille : ${q.famille}` : "Nouveau fournisseur";
  return (
    <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && onClose()} onKeyDown={(e) => { if (e.key === "Escape") onClose(); if (e.key === "Enter") { e.preventDefault(); submit(); } }}>
      <div className="modal af-quick" role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head"><h2>{title}</h2><button type="button" className="icon-btn" onClick={onClose} aria-label="Fermer"><X size={20} /></button></div>
        {q.kind !== "fournisseur" ? (
          <div className="cf-grid af-q2">
            <div className="field"><label htmlFor="q-code">Code (facultatif)</label><input id="q-code" value={d.code} onChange={set("code")} placeholder="Ex. 003" autoFocus /></div>
            <div className="field"><label htmlFor="q-lib">Libellé</label><input id="q-lib" value={d.libelle} onChange={set("libelle")} /></div>
          </div>
        ) : (
          <div className="cf-grid">
            <div className="field"><label htmlFor="q-fcode">Code (vide = automatique)</label><input id="q-fcode" value={d.code} onChange={set("code")} autoFocus /></div>
            <div className="field"><label htmlFor="q-fname">Nom du fournisseur</label><input id="q-fname" value={d.name} onChange={set("name")} /></div>
            <div className="field"><label htmlFor="q-fcontact">Contact</label><input id="q-fcontact" value={d.contact} onChange={set("contact")} /></div>
            <div className="field"><label htmlFor="q-fmail">E-mail</label><input id="q-fmail" type="email" value={d.email} onChange={set("email")} /></div>
            <div className="field"><label htmlFor="q-ftel">Téléphone</label><input id="q-ftel" type="tel" value={d.phone} onChange={set("phone")} /></div>
            <div className="field"><label htmlFor="q-fdelai">Délai de livraison (jours)</label><input id="q-fdelai" inputMode="numeric" value={d.delai} onChange={set("delai")} /></div>
          </div>
        )}
        {err && <p className="err-txt" role="alert">{err}</p>}
        <div className="row" style={{ marginTop: ".4rem" }}>
          <button type="button" className="btn btn-primary" onClick={submit} disabled={pending}>{pending ? "Création…" : "Créer et choisir"}</button>
          <button type="button" className="btn" onClick={onClose}>Annuler</button>
        </div>
      </div>
    </div>
  );
}

export type MasqueConf = { code: string; label: string; grilles: string[] };

/**
 * Article sans dimension ou avec dimensions : choix d'un masque (croisement de grilles), puis des valeurs à générer.
 * Le masque est verrouillé tant que des déclinaisons existent.
 */
type DimPanel = { kind: "valeurs"; dim: number; grille: string } | { kind: "grille"; dim: number } | { kind: "masque" } | null;

/** Petit panneau en ligne de la fiche : ajout de valeurs à une grille, nouvelle grille, enregistrement d'un masque (gérant). */
function DimInline({ panel, onClose, onDone, dims, grilles, codes }: { panel: NonNullable<DimPanel>; onClose: () => void; onDone: (r: { grille?: GrilleConf; masque?: MasqueConf }) => void; dims: DimConf; grilles: GrilleConf[]; codes: string[] }) {
  const [nom, setNom] = useState("");
  const [vals, setVals] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const g = panel.kind === "valeurs" ? grilles.find((x) => x.code === panel.grille) : undefined;
  const titre = panel.kind === "valeurs" ? `Ajouter des valeurs à « ${g?.label} »` : panel.kind === "grille" ? `Nouvelle grille de ${dims.noms[panel.dim - 1].toLowerCase()}` : "Enregistrer ces grilles comme masque";
  const go = async () => {
    setBusy(true); setErr("");
    try {
      if (panel.kind === "valeurs") { const r = await ajouterValeursGrille(panel.grille, vals); if (r.ok) onDone({ grille: r.grille }); else setErr(r.error); }
      else if (panel.kind === "grille") { const r = await creerGrille(panel.dim, nom, vals); if (r.ok) onDone({ grille: r.grille }); else setErr(r.error); }
      else { const r = await creerMasque(nom, codes); if (r.ok) onDone({ masque: r.masque }); else setErr(r.error); }
    } catch { setErr("Enregistrement impossible"); }
    setBusy(false);
  };
  return (
    <div className="dim-inline" role="group" aria-label={titre}>
      <b>{titre}</b>
      {panel.kind !== "valeurs" && <input value={nom} onChange={(e) => setNom(e.target.value)} placeholder={panel.kind === "grille" ? "Nom de la grille, ex. Tailles enfant" : "Nom du masque, ex. Pantalon"} aria-label="Nom" autoFocus />}
      {panel.kind === "masque" ? <p className="hint" style={{ margin: 0 }}>{codes.map((c) => grilles.find((x) => x.code === c)?.label ?? c).join(" × ")}</p>
        : <input value={vals} onChange={(e) => setVals(e.target.value)} placeholder="Valeurs séparées par des virgules, ex. 2 ans, 4 ans, 6 ans" aria-label="Valeurs" autoFocus={panel.kind === "valeurs"} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); go(); } }} />}
      {err && <p className="err-box" style={{ margin: 0 }}>{err}</p>}
      <div className="row"><button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={go}>Enregistrer</button><button type="button" className="btn btn-sm" onClick={onClose}>Annuler</button></div>
    </div>
  );
}

function exclusInit(p: Record<string, unknown>): string[] {
  try { const a = JSON.parse(String(p.combosExclus ?? "[]")); return Array.isArray(a) ? a.map(String) : []; } catch { return []; }
}

/** Grille de saisie : chaque case = une combinaison (ex. Bleu × S) ; décochée, l'article dimensionné n'est pas créé. */
function GrilleCombos({ axes, noms, exclus, setExclus }: { axes: AxeSel[]; noms: string[]; exclus: Set<string>; setExclus: (s: Set<string>) => void }) {
  const flip = (k: string) => { const n = new Set(exclus); if (n.has(k)) n.delete(k); else n.add(k); setExclus(n); };
  const all = axes.reduce<string[][]>((acc, a) => acc.flatMap((c) => a.values.map((v) => [...c, v])), [[]]).map((c) => c.join("|"));
  const setAll = (on: boolean) => setExclus(on ? new Set() : new Set(all));
  const head = (
    <div className="row" style={{ gap: ".4rem", marginBottom: ".4rem" }}>
      <b style={{ flex: 1 }}>Grille de saisie : coche les combinaisons qui existent</b>
      <button type="button" className="btn btn-sm" onClick={() => setAll(true)}>Tout cocher</button>
      <button type="button" className="btn btn-sm" onClick={() => setAll(false)}>Tout décocher</button>
    </div>
  );
  if (axes.length === 2) {
    const [a, b] = axes;
    const colOn = (v: string) => b.values.every((w) => !exclus.has(`${v}|${w}`));
    const rowOn = (w: string) => a.values.every((v) => !exclus.has(`${v}|${w}`));
    const setCol = (v: string) => { const on = !colOn(v); const n = new Set(exclus); b.values.forEach((w) => (on ? n.delete(`${v}|${w}`) : n.add(`${v}|${w}`))); setExclus(n); };
    const setRow = (w: string) => { const on = !rowOn(w); const n = new Set(exclus); a.values.forEach((v) => (on ? n.delete(`${v}|${w}`) : n.add(`${v}|${w}`))); setExclus(n); };
    return (
      <div className="combo-grid">
        {head}
        <div className="combo-scroll">
          <table className="combo-table">
            <thead><tr><th>{noms[b.dim - 1]} \ {noms[a.dim - 1]}</th>{a.values.map((v) => <th key={v}><button type="button" className="linkish" onClick={() => setCol(v)} title="Cocher ou décocher la colonne">{v}</button></th>)}</tr></thead>
            <tbody>
              {b.values.map((w) => (
                <tr key={w}>
                  <th><button type="button" className="linkish" onClick={() => setRow(w)} title="Cocher ou décocher la ligne">{w}</button></th>
                  {a.values.map((v) => { const k = `${v}|${w}`; return <td key={k}><input type="checkbox" aria-label={`${v} ${w}`} checked={!exclus.has(k)} onChange={() => flip(k)} /></td>; })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }
  return (
    <div className="combo-grid">
      {head}
      <div className="chips">
        {all.map((k) => <label key={k} className={`chip ${exclus.has(k) ? "" : "on"}`}><input type="checkbox" checked={!exclus.has(k)} onChange={() => flip(k)} />{k.split("|").join(" / ")}</label>)}
      </div>
    </div>
  );
}

function Declinaisons({ dims, grilles: grilles0, masques: masques0, initial, initialMasque, initialExclus = [], hasVariants, canManage }: { dims: DimConf; grilles: GrilleConf[]; masques: MasqueConf[]; initial: AxeSel[]; initialMasque: string; initialExclus?: string[]; hasVariants: boolean; canManage: boolean }) {
  const [exclus, setExclus] = useState(() => new Set(initialExclus));
  const [grilles, setGrilles] = useState(grilles0);
  const [masques, setMasques] = useState(masques0);
  const [panel, setPanel] = useState<DimPanel>(null);
  const [avec, setAvec] = useState(initial.length > 0 || hasVariants);
  const [masque, setMasque] = useState(initialMasque);
  const [axes, setAxes] = useState<Record<number, AxeSel>>(() => Object.fromEntries(initial.map((a) => [a.dim, a])));
  const [shown, setShown] = useState<number[]>(() => (initial.length ? initial.map((a) => a.dim) : [1]));
  const m = masques.find((x) => x.code === masque);
  const lockGrids = !!m || hasVariants;
  const used = Object.values(axes).filter((a) => shown.includes(a.dim) && a.grille && a.values.length);
  const usedSorted = [...used].sort((x, y) => x.dim - y.dim);
  const allKeys = usedSorted.length ? usedSorted.reduce<string[][]>((acc, a) => acc.flatMap((c) => a.values.map((v) => [...c, v])), [[]]).map((c) => c.join("|")) : [];
  const count = allKeys.filter((k) => !exclus.has(k)).length;
  const choose = (dim: number, code: string) => {
    const g = grilles.find((x) => x.code === code);
    setAxes((x) => ({ ...x, [dim]: { dim, grille: code, values: g ? [...g.values] : [] } }));
  };
  const pickMasque = (code: string) => {
    setMasque(code);
    const mm = masques.find((x) => x.code === code);
    if (!mm) return;
    const gs = mm.grilles.map((c) => grilles.find((g) => g.code === c)).filter((g): g is GrilleConf => !!g);
    setAxes(Object.fromEntries(gs.map((g) => [g.dim, { dim: g.dim, grille: g.code, values: [...g.values] }])));
    setShown(gs.map((g) => g.dim));
  };
  const toggle = (dim: number, v: string) =>
    setAxes((x) => {
      const a = x[dim];
      const g = grilles.find((y) => y.code === a.grille)!;
      const vals = a.values.includes(v) ? a.values.filter((y) => y !== v) : g.values.filter((y) => y === v || a.values.includes(y));
      return { ...x, [dim]: { ...a, values: vals } };
    });
  const done = (r: { grille?: GrilleConf; masque?: MasqueConf }) => {
    const p = panel;
    setPanel(null);
    if (r.masque) { setMasques((m) => [...m, r.masque!]); setMasque(r.masque.code); return; }
    const g = r.grille!;
    setGrilles((gs) => (gs.some((x) => x.code === g.code) ? gs.map((x) => (x.code === g.code ? g : x)) : [...gs, g]));
    if (p?.kind === "grille") setAxes((x) => ({ ...x, [g.dim]: { dim: g.dim, grille: g.code, values: [...g.values] } }));
    else setAxes((x) => { const a = x[g.dim]; const old = grilles.find((y) => y.code === g.code)?.values ?? []; return { ...x, [g.dim]: { ...a, values: g.values.filter((v) => a.values.includes(v) || !old.includes(v)) } }; });
  };
  const nextDim = Array.from({ length: dims.nb }, (_, i) => i + 1).find((d) => !shown.includes(d));

  return (
    <div className="decl">
      <div className="decl-mode" role="radiogroup" aria-label="Dimensions de l'article">
        <label className={!avec ? "on" : ""}><input type="radio" name="avecDim" value="" checked={!avec} disabled={hasVariants} onChange={() => setAvec(false)} />Article simple<small>sans dimension</small></label>
        <label className={avec ? "on" : ""}><input type="radio" name="avecDim" value="1" checked={avec} onChange={() => setAvec(true)} />Article générique<small>avec dimensions : crée les articles dimensionnés</small></label>
      </div>
      {avec && (
        <>
          <div className="decl-row">
            <div className="field">
              <label htmlFor="a-masque">Masque de dimensions</label>
              <select id="a-masque" name={hasVariants ? undefined : "masque"} value={masque} disabled={hasVariants} onChange={(e) => pickMasque(e.target.value)}>
                <option value="">— Grilles au choix —</option>
                {masques.map((x) => <option key={x.code} value={x.code}>{x.label} ({x.grilles.map((c) => grilles.find((g) => g.code === c)?.label ?? c).join(" × ")})</option>)}
              </select>
              {hasVariants && <input type="hidden" name="masque" value={masque} />}
            </div>
            <p className="hint" style={{ paddingTop: "1.6rem", margin: 0 }}>{hasVariants ? "Masque verrouillé : des articles dimensionnés existent. Tu peux encore cocher ou décocher des valeurs." : "Le masque préremplit les grilles à croiser ; il reste verrouillé une fois les articles dimensionnés créés."}</p>
          </div>
          {shown.map((dim) => {
            const a = axes[dim];
            const g = grilles.find((x) => x.code === a?.grille);
            const offer = grilles.filter((x) => x.dim === dim);
            return (
              <div key={dim} className="decl-row">
                <div className="field">
                  <label htmlFor={`dim-${dim}`}>{dims.noms[dim - 1]}</label>
                  <select id={`dim-${dim}`} name={lockGrids ? undefined : `dim_grille_${dim}`} value={a?.grille ?? ""} disabled={lockGrids} onChange={(e) => choose(dim, e.target.value)}>
                    <option value="">— Pas de {dims.noms[dim - 1].toLowerCase()} —</option>
                    {(offer.length ? offer : grilles).map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}
                  </select>
                  {lockGrids && a?.grille && <input type="hidden" name={`dim_grille_${dim}`} value={a.grille} />}
                  {canManage && (
                    <div className="dim-acts">
                      {g && <button type="button" className="linkish" onClick={() => setPanel({ kind: "valeurs", dim, grille: g.code })}>+ valeur</button>}
                      {!lockGrids && <button type="button" className="linkish" onClick={() => setPanel({ kind: "grille", dim })}>+ grille</button>}
                    </div>
                  )}
                </div>
                {g && (
                  <div className="decl-vals" role="group" aria-label={`Valeurs de ${dims.noms[dim - 1]}`}>
                    {g.values.map((v) => (
                      <label key={v} className={`chip ${a.values.includes(v) ? "on" : ""}`}>
                        <input type="checkbox" name={`dim_val_${dim}`} value={v} checked={a.values.includes(v)} onChange={() => toggle(dim, v)} />{v}
                      </label>
                    ))}
                  </div>
                )}
                {panel && panel.kind !== "masque" && panel.dim === dim && <DimInline panel={panel} onClose={() => setPanel(null)} onDone={done} dims={dims} grilles={grilles} codes={[]} />}
              </div>
            );
          })}
          {usedSorted.length > 1 && allKeys.length <= ALERTE_COMBINAISONS && <GrilleCombos axes={usedSorted} noms={dims.noms} exclus={exclus} setExclus={setExclus} />}
          <input type="hidden" name="combos_exclus" value={JSON.stringify(allKeys.filter((k) => exclus.has(k)))} />
          {panel?.kind === "masque" && <DimInline panel={panel} onClose={() => setPanel(null)} onDone={done} dims={dims} grilles={grilles} codes={used.map((a) => a.grille)} />}
          <div className="decl-foot">
            {canManage && !masque && !hasVariants && used.length > 0 && <button type="button" className="btn btn-sm" onClick={() => setPanel({ kind: "masque" })}>Enregistrer comme masque</button>}
            {!lockGrids && nextDim && <button type="button" className="btn btn-sm" onClick={() => setShown([...shown, nextDim])}>+ {dims.noms[nextDim - 1]}</button>}
            <span className={`decl-count ${count > MAX_COMBINAISONS ? "bad" : count > 100 ? "warn" : ""}`}>
              {count ? `${count} combinaison${count > 1 ? "s" : ""}` : "Aucune combinaison"}
              {allKeys.length > count ? ` sur ${allKeys.length}` : ""}
              {count > MAX_COMBINAISONS ? ` : trop pour un article (${MAX_COMBINAISONS} au maximum)` : count > ALERTE_COMBINAISONS ? ` : attention, ${count} articles dimensionnés vont être créés (codes-barres, stocks) ; vérifie les valeurs avant de générer` : count > 100 ? " : c'est beaucoup, vérifie les valeurs cochées" : ""}
            </span>
            <button className="btn btn-primary btn-sm" name="action" value="generer" disabled={!count || count > MAX_COMBINAISONS}>
              {hasVariants ? "Mettre à jour les articles dimensionnés" : "Générer les articles dimensionnés"}
            </button>
          </div>
          <p className="hint">Chaque combinaison cochée devient un article dimensionné rattaché à ce générique : même code article que le générique (ex. 256, en Bleu / S), son propre code-barres EAN 13 créé automatiquement, son stock et, si besoin, son prix. Il reprend les informations du générique. Une valeur décochée désactive l&apos;article dimensionné sans effacer son historique.</p>
        </>
      )}
    </div>
  );
}

type VEdit = { ean: string; autres: string; prix: string; pa: string; actif: boolean };

/**
 * Onglet Dimension d'un article générique : grille compacte (colonnes = valeurs d'une dimension, lignes = code-barres,
 * prix d'achat, dernier prix de revient, prix de vente), ou tableau détaillé (case « Détail »).
 */
function DimensionsArticle({ variants, noms, parentPrice, parentPa, nextEan, stockModule, detail }: { variants: Variante[]; noms: string[]; parentPrice: string; parentPa: string; nextEan: number; stockModule: boolean; detail: boolean }) {
  const [ed, setEd] = useState<Record<string, VEdit>>(() => Object.fromEntries(variants.map((v) => [v.id, { ean: v.ean, autres: v.autres, prix: v.prix, pa: v.pa, actif: v.active }])));
  const set = (id: string, k: keyof VEdit, val: string | boolean) => setEd((e) => ({ ...e, [id]: { ...e[id], [k]: val } }));
  const fill = () => { let n = nextEan; setEd((e) => Object.fromEntries(variants.map((v) => [v.id, { ...e[v.id], ean: e[v.id].ean || eanInterne(n++) }]))); };
  const nb = Math.max(...variants.map((v) => v.values.length));
  // Grille : colonnes = 1re dimension, groupes de lignes = autres dimensions (« Aucune » s'il n'y en a qu'une).
  const uniq = (xs: string[]) => [...new Set(xs)];
  const cols = uniq(variants.map((v) => v.values[0] ?? ""));
  const groups = uniq(variants.map((v) => v.values.slice(1).join(" / ")));
  const at = (g: string, c: string) => variants.find((v) => (v.values[0] ?? "") === c && v.values.slice(1).join(" / ") === g);
  const ordered = detail ? variants : groups.flatMap((g) => cols.map((c) => at(g, c)).filter((v): v is Variante => !!v));
  const lab = (v: Variante) => v.values.join(" ");
  const ROWS: { key: "ean" | "pa" | "pr" | "prix"; label: string }[] = [
    { key: "ean", label: "Code à barres" }, { key: "pa", label: "PA HT (€)" }, { key: "pr", label: "Dernier P.R. (€)" }, { key: "prix", label: "PV détail TTC (€)" },
  ];
  const cell = (v: Variante, k: "ean" | "pa" | "pr" | "prix") => {
    const e = ed[v.id];
    if (k === "pr") return <span className="dg-ro">{v.pr || "—"}</span>;
    if (k === "ean") return <input name="v_ean" value={e.ean} onChange={(x) => set(v.id, "ean", x.target.value.trim())} aria-label={`Code-barres ${lab(v)}`} aria-invalid={/^\d{13}$/.test(e.ean) && !eanValide(e.ean, "EAN 13")} />;
    if (k === "pa") return <input name="v_pa" inputMode="decimal" value={e.pa} placeholder={parentPa} onChange={(x) => set(v.id, "pa", x.target.value)} aria-label={`Prix d'achat ${lab(v)}`} />;
    return <input name="v_prix" inputMode="decimal" value={e.prix} placeholder={parentPrice} onChange={(x) => set(v.id, "prix", x.target.value)} aria-label={`Prix ${lab(v)}`} />;
  };
  return (
    <>
      {/* Identifiants dans l'ordre des saisies, pour l'enregistrement */}
      {ordered.map((v) => <input key={v.id} type="hidden" name="v_id" value={v.id} />)}
      {!detail && ordered.map((v) => <span key={v.id} hidden><input name="v_autres" value={ed[v.id].autres} readOnly />{ed[v.id].actif && <input name="v_actif" value={v.id} readOnly />}</span>)}
      <div className="row" style={{ marginBottom: ".5rem" }}>
        <p className="muted" style={{ margin: 0, flex: 1 }}>{variants.length} article(s) dimensionné(s), même code article {variants[0]?.sku ? `(${variants[0].sku})` : ""}. Case vide = valeur du générique (PV {parentPrice} €{parentPa ? `, PA ${parentPa} €` : ""}).</p>
        <button type="button" className="btn btn-sm" onClick={fill}>Créer les codes-barres manquants</button>
      </div>
      {!detail ? (
        <div className="lines-ed">
          <table className="dim-grid">
            <thead><tr><th colSpan={2} />{cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
            <tbody>
              {groups.map((g) => ROWS.map((r, ri) => (
                <tr key={g + r.key} className={ri === 0 ? "dg-first" : ""}>
                  {ri === 0 && <th rowSpan={ROWS.length} className="dg-group">{g || "Aucune"}</th>}
                  <th className="dg-row">{r.label}</th>
                  {cols.map((c) => { const v = at(g, c); return <td key={c} className={v ? (v.active ? "" : "dg-off") : "dg-none"}>{v ? cell(v, r.key) : ""}</td>; })}
                </tr>
              )))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="lines-ed">
          <table className="list decl-table">
            <thead>
              <tr>
                {noms.slice(0, nb).map((n) => <th key={n}>{n}</th>)}
                <th>Code article</th><th>Code-barres</th><th>Autres codes</th><th className="num">PA HT (€)</th><th className="num">PV TTC (€)</th>{stockModule && <th className="num">Stock</th>}<th>Actif</th>
              </tr>
            </thead>
            <tbody>
              {variants.map((v) => (
                <tr key={v.id} style={{ opacity: ed[v.id].actif ? 1 : 0.55 }}>
                  {v.values.map((x, j) => <td key={j}><b>{x}</b></td>)}
                  <td className="muted">{v.sku}</td>
                  <td>{cell(v, "ean")}</td>
                  <td><input name="v_autres" value={ed[v.id].autres} onChange={(x) => set(v.id, "autres", x.target.value)} aria-label={`Autres codes ${lab(v)}`} /></td>
                  <td className="num">{cell(v, "pa")}</td>
                  <td className="num">{cell(v, "prix")}</td>
                  {stockModule && <td className="num"><a href={`/app/stock/article?id=${v.id}`}>{v.stock ?? "—"}</a></td>}
                  <td><input type="checkbox" name="v_actif" value={v.id} checked={ed[v.id].actif} onChange={(x) => set(v.id, "actif", x.target.checked)} aria-label={`Actif ${lab(v)}`} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="hint">Autres codes (ancien code, code fournisseur…), activation et stock : case « Détail ». Le stock se modifie par les réceptions, mouvements et inventaires.</p>
    </>
  );
}

function Soon({ children }: { children: React.ReactNode }) {
  return <p className="af-soon"><span className="soon-badge">à venir</span>{children}</p>;
}

/** Fiche article : onglets Général, Tarification, Caractéristiques, Informations (tous les champs sont envoyés). */
/** Référencement (GYL 10 déc.) : un article chez plusieurs fournisseurs, chacun avec sa référence, son prix d'achat et ses codes-barres. */
type LigneRef = { k: number; f: string; ref: string; pa: string; codes: string; cond: string };
function Referencement({ initial, libres, principal, setPrincipal }: { initial: Reference[]; libres: string[]; principal: string; setPrincipal: (f: string) => void }) {
  const eu = (c: number | null) => (c == null ? "" : (c / 100).toFixed(2).replace(".", ","));
  const [rows, setRows] = useState<LigneRef[]>(() => [...initial.map((r, i) => ({ k: i, f: r.fournisseur, ref: r.ref, pa: eu(r.paCents), codes: r.codes.join(" "), cond: r.condit ? String(r.condit).replace(".", ",") : "" })), { k: initial.length, f: "", ref: "", pa: "", codes: "", cond: "" }]);
  const set = (k: number, patch: Partial<LigneRef>) => setRows((rs) => {
    const n = rs.map((r) => (r.k === k ? { ...r, ...patch } : r));
    return n[n.length - 1].f ? [...n, { k: Math.max(...n.map((x) => x.k)) + 1, f: "", ref: "", pa: "", codes: "", cond: "" }] : n;
  });
  return (
    <>
      <input type="hidden" name="rf_present" value="1" />
      <div className="grille-scroll">
        <table className="list grille-saisie af-refs">
          <thead><tr><th style={{ width: 70 }}>Principal</th><th>Fournisseur</th><th>Réf. fournisseur</th><th className="num">PA HT (€)</th><th>Codes-barres du fournisseur</th><th className="num">Conditionnement</th><th className="tb-del" /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.k}>
                <td style={{ textAlign: "center" }}><input type="radio" name="rf_principal_choix" checked={!!r.f && r.f === principal} disabled={!r.f} onChange={() => setPrincipal(r.f)} aria-label={`Fournisseur principal ${r.f}`} /></td>
                <td><input name="rf_f" list="af-suppliers" value={r.f} onChange={(e) => set(r.k, { f: e.target.value })} aria-label="Fournisseur" /></td>
                <td><input name="rf_ref" value={r.ref} onChange={(e) => set(r.k, { ref: e.target.value })} aria-label="Référence fournisseur" /></td>
                <td className="num"><input name="rf_pa" inputMode="decimal" value={r.pa} onChange={(e) => set(r.k, { pa: e.target.value })} style={{ width: "6rem", textAlign: "right" }} aria-label="Prix d'achat HT" /></td>
                <td><input name="rf_codes" value={r.codes} onChange={(e) => set(r.k, { codes: e.target.value })} placeholder="Un ou plusieurs codes, séparés par un espace" aria-label="Codes-barres du fournisseur" style={{ width: "100%" }} /></td>
                <td className="num"><input name="rf_cond" inputMode="decimal" value={r.cond} onChange={(e) => set(r.k, { cond: e.target.value })} style={{ width: "5rem", textAlign: "right" }} aria-label="Conditionnement" /></td>
                <td className="tb-del">{r.f && <button type="button" className="icon-btn" aria-label="Retirer ce fournisseur" onClick={() => setRows((rs) => rs.filter((x) => x.k !== r.k))}><Trash2 size={14} /></button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="field" style={{ marginTop: ".4rem", maxWidth: "40rem" }}><label htmlFor="a-libres">Autres codes-barres (sans fournisseur)</label><input id="a-libres" name="autresLibres" defaultValue={libres.join(" ")} /></div>
    </>
  );
}

export type RecetteProps = Omit<Parameters<typeof RecetteEditor>[0], "vatRate" | "prixTtc" | "onPrix">;
export function ArticleForm({
  a, metier, partagesNoms = [], listes, categories, productTypes, vatRates, defaultVat, suppliers, others, customFields, stockModule,
  autoCode, nextCode = "", refRequired, costRequired, nextEan, stats, action, canCreate = true, dims, grilles, masques = [], variants = [], initialTab = "general", sousFamilles = [], famillesCompta = [], recette,
}: {
  a: ArticleData | null;
  metier: string;
  partagesNoms?: string[];
  listes: Listes;
  categories: { id: string; name: string }[];
  productTypes: { key: string; label: string }[];
  vatRates: { rate: number; label: string }[];
  defaultVat: number;
  suppliers: string[];
  others: { id: string; label: string }[];
  customFields: CustomField[];
  stockModule: boolean;
  autoCode: boolean;
  nextCode?: string;
  refRequired: boolean;
  costRequired: boolean;
  nextEan: number;
  stats: ArticleStats;
  action: (f: FormData) => Promise<{ error: string } | void>;
  canCreate?: boolean;
  dims: DimConf;
  grilles: GrilleConf[];
  masques?: MasqueConf[];
  variants?: Variante[];
  initialTab?: string;
  sousFamilles?: SousFamilleChoix[];
  famillesCompta?: { code: string; label: string }[];
  recette?: RecetteProps;
}) {
  const p = a?.profile ?? {};
  const [formErr, setFormErr] = useState("");
  const [tab, setTab] = useState<"general" | "tarif" | "refs" | "carac" | "decl" | "infos" | "recette">(
    (["general", "tarif", "refs", "carac", "decl", "infos", "recette"] as const).find((t) => t === (initialTab === "declinaisons" ? "decl" : initialTab)) ?? (variants.length ? "decl" : "general"),
  );
  // Onglet Dimension : grille compacte ou détail, paramétrage (masque, grilles, combinaisons) replié.
  const [detail, setDetail] = useState(false);
  const [param, setParam] = useState(false);
  const masqueLabel = masques.find((m) => m.code === str(p, "masque"))?.label ?? "";
  const axesInit: AxeSel[] = (() => { try { const x = JSON.parse(String(p.declinaisons ?? "[]")); return Array.isArray(x) ? x : []; } catch { return []; } })();
  // Classement et fournisseur : valeurs suivies pour pouvoir choisir une valeur créée à la volée.
  const [opts, setOpts] = useState({ rayons: listes.rayons, familles: listes.familles, saisons: listes.saisons, marques: listes.marques, collections: listes.collections });
  const [cls, setCls] = useState({
    rayon: str(p, "rayon"), famille: str(p, "famille"), sousFamille: str(p, "sousFamille"), saison: str(p, "saison"),
    marque: str(p, "marque") || String(a?.attributes.marque ?? ""), collection: str(p, "collection"),
  });
  // Sous-familles de la famille choisie (Paramètres › Articles).
  const [sfList, setSfList] = useState(sousFamilles);
  const sfOpts = sfList.filter((x) => x.famille === cls.famille && x.active).map((x) => x.value);
  /** Liste de classement avec création rapide (rayon, famille, saison, marque, collection). */
  const liste = (n: "rayon" | "famille" | "saison" | "marque" | "collection", key: "rayons" | "familles" | "saisons" | "marques" | "collections", l: string) => (
    <LS n={n} l={l} opts={opts[key]} value={cls[n]} canAdd={canCreate}
      onChange={(v) => setCls((c) => {
        const x = { ...c, [n]: v };
        // Changement de famille : la sous-famille qui n'en fait pas partie est retirée.
        if (n === "famille" && c.sousFamille && !sfList.some((y) => y.famille === v && y.value === c.sousFamille)) x.sousFamille = "";
        return x;
      })}
      onAdd={() => setQuick({ kind: "liste", key, field: n, label: l })} />
  );
  const [fourn, setFourn] = useState(str(p, "fournisseur"));
  const [fournList, setFournList] = useState(suppliers);
  const [quick, setQuick] = useState<Quick | null>(null);
  // Création d'un fournisseur : fiche complète dans une fenêtre ; une fois enregistré, il est choisi ici.
  const [ficheFourn, setFicheFourn] = useState(false);
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.data?.type !== "fournisseur-choisi" || typeof e.data.name !== "string") return;
      const v: string = e.data.name;
      setFournList((l) => (l.includes(v) ? l : [...l, v].sort((x, y) => x.localeCompare(y, "fr"))));
      setFourn(v);
      setFicheFourn(false);
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  // ---- Prix : saisie TTC ou HT, l'autre est calculé avec la TVA ----
  const [vat, setVat] = useState(a?.vatRate ?? defaultVat);
  const [ttc, setTtc] = useState(eur(a?.priceCents));
  const [ht, setHt] = useState(a ? eur(htFromTtc(a.priceCents, a.vatRate)) : "");
  const [cost, setCost] = useState(eur(a?.costCents));
  const [revient, setRevient] = useState(eur(p.revientCents as number | undefined));
  const [coef, setCoef] = useState(str(p, "coef"));
  const [coefBase, setCoefBase] = useState(str(p, "coefBase") || "achat");
  const [arrondi, setArrondi] = useState(str(p, "arrondi"));
  const [margeSur, setMargeSur] = useState(str(p, "margeSur") || "achat");
  const [margeMin, setMargeMin] = useState(str(p, "margeMin"));
  const [tenuStock, setTenuStock] = useState(a ? a.stock !== null : stockModule);
  const [ean, setEan] = useState(str(p, "codeBarre") || String(a?.attributes.code_barre ?? ""));
  const [eanType, setEanType] = useState(str(p, "typeCodeBarre") || "EAN 13");

  const onTtc = (v: string) => { setTtc(v); const c = parse(v); setHt(c == null ? "" : eur(htFromTtc(c, vat))); };
  const onHt = (v: string) => { setHt(v); const c = parse(v); setTtc(c == null ? "" : eur(Math.round(c * (1 + vat / 10000)))); };
  const onVat = (r: number) => { setVat(r); const c = parse(ttc); if (c != null) setHt(eur(htFromTtc(c, r))); };

  const pmp = typeof p.pmpCents === "number" ? p.pmpCents : null;
  const baseCoef = coefBase === "revient" ? parse(revient) : parse(cost);
  const calcule = () => {
    const k = Number(coef.replace(",", "."));
    if (!baseCoef || !k) return;
    onTtc(eur(prixCalcule(baseCoef, k, vat, arrondi)));
  };
  const prixPropose = (() => { const k = Number(coef.replace(",", ".")); return baseCoef && k ? prixCalcule(baseCoef, k, vat, arrondi) : null; })();
  const tarifsFourn = (() => { try { const t = typeof p.tarifsAchat === "string" ? JSON.parse(p.tarifsAchat) : null; return t && typeof t === "object" ? (Object.entries(t) as [string, { ref?: string; paCents: number | null }][]) : []; } catch { return []; } })();
  const costForMargin = margeSur === "pmp" ? pmp ?? parse(cost) : margeSur === "revient" ? parse(revient) ?? parse(cost) : parse(cost);
  const m = useMemo(() => marge(parse(ttc) ?? 0, vat, costForMargin), [ttc, vat, costForMargin]);
  const sousMin = margeMin.trim() !== "" && m.taux != null && m.taux < Number(margeMin.replace(",", "."));
  const eanOk = !ean || eanValide(ean, eanType);

  const flagOf = (k: string) => (typeof p[k] === "boolean" ? (p[k] as boolean) : CASES.find((c) => c.key === k)!.def);

  return (
    <form
      action={async (f) => { setFormErr(""); const r = await action(f); if (r?.error) setFormErr(r.error); }}
      className="card cf af"
      onInvalidCapture={(e) => {
        // Champ obligatoire dans un onglet caché : on ouvre cet onglet.
        const t = (e.target as HTMLElement).closest("[data-tab]")?.getAttribute("data-tab");
        if (t && t !== tab) setTab(t as typeof tab);
      }}
    >
      <input type="hidden" name="id" value={a?.id ?? ""} />
      <div className="af-head">
        <div className="field af-code">
          <label htmlFor="a-sku">Code article</label>
          <input id="a-sku" name="sku" defaultValue={a?.sku ?? ""} required={!autoCode} readOnly={autoCode && !!(a?.sku || !a)} placeholder={autoCode ? `Automatique : ${nextCode}` : "Saisi à la main, unique"} title={autoCode ? "Code automatique (Paramètres société > Articles)" : undefined} />
        </div>
        <div className="af-names">
          <div className="field"><label htmlFor="a-name">Libellé</label><input id="a-name" name="name" required defaultValue={a?.name ?? ""} placeholder="Nom affiché en caisse et sur le ticket" /></div>
          <div className="field"><label htmlFor="a-libelle2" className="sr-only">Libellé (suite)</label><input id="a-libelle2" name="libelle2" defaultValue={str(p, "libelle2")} placeholder="Libellé (suite, facultatif)" /></div>
        </div>
      </div>

      <div className="onglets-bloc">
      <div className="tabs" style={{ marginBottom: "1rem" }} role="tablist">
        {([["general", "Général"], ["tarif", "Tarification"], ["refs", "Référencement"], ["carac", "Caractéristiques"], ...(recette ? [["recette", "Recette"] as const] : []), ...(variants.length ? [["decl", `Dimension (${variants.length})`] as const] : []), ["infos", "Informations"]] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={`tab ${tab === k ? "on" : ""}`} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>

      {/* ---------------- Général ---------------- */}
      <div hidden={tab !== "general"} data-tab="general">
        <div className="cf-grid af-top">
          <S p={p} n="nature" l="Nature" opts={NATURES} v={str(p, "nature") || "Marchandise"} none="—" />
          <div className="field">
            <label htmlFor="a-type">Type de vente</label>
            <select id="a-type" name="type" defaultValue={a?.type}>{productTypes.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</select>
          </div>
          <S p={p} n="division" l="Division commerciale" opts={listes.divisions} />
          <div className="field">
            <label htmlFor="a-cat">Catégorie (caisse)</label>
            <select id="a-cat" name="categoryId" defaultValue={a?.categoryId ?? ""}>
              <option value="">— Aucune —</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
        </div>

        {metier === "restauration" && (
          <fieldset className="af-dims">
            <legend>Groupes d&apos;options</legend>
            <GroupesEditeur initial={p.groupesOptions} partages={partagesNoms} valeurs={listes.valeursOptions ?? []} canCreate={canCreate} />
          </fieldset>
        )}
        {dims.actif ? (
          <fieldset className="af-dims">
            <legend>{metier === "restauration" ? "Déclinaisons (article générique)" : metier === "services" ? "Durées (article générique)" : "Article simple ou générique (dimensions)"}</legend>
            <a className="af-dimlink" href="/app/parametres/societe/dimensions" target="_top">⚙ Gérer les dimensions, grilles et masques</a>
            {variants.length > 0 ? (
              <div className="row">
                <p style={{ margin: 0, flex: 1 }}>Article générique{masqueLabel ? <> · masque <b>{masqueLabel}</b></> : null} : {variants.length} article(s) dimensionné(s), même code article.</p>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => setTab("decl")}>Voir les dimensions</button>
              </div>
            ) : grilles.length ? (
              <Declinaisons dims={dims} grilles={grilles} masques={masques} initial={axesInit} initialMasque={str(p, "masque")} initialExclus={exclusInit(p)} hasVariants={false} canManage={canCreate} />
            ) : (
              <p className="muted">Aucune grille pour l&apos;instant.</p>
            )}
            {metier === "services" && (
              <div className="cf-grid"><div className="field"><label htmlFor="a-duree">Durée de la prestation (minutes)</label><input id="a-duree" name="duree" inputMode="numeric" defaultValue={String(a?.attributes.duree ?? str(p, "duree"))} /></div></div>
            )}
          </fieldset>
        ) : (
        <fieldset className="af-dims">
          <legend>{metier === "restauration" ? "Déclinaisons" : metier === "services" ? "Durée" : "Dimensions"}</legend>
          <a className="af-dimlink" href="/app/parametres/societe/dimensions" target="_top">⚙ Activer les dimensions (tailles, couleurs, options…)</a>
          {metier === "restauration" ? null : metier === "services" ? (
            <div className="cf-grid">
              <div className="field"><label htmlFor="a-duree">Durée de la prestation (minutes)</label><input id="a-duree" name="duree" inputMode="numeric" defaultValue={String(a?.attributes.duree ?? str(p, "duree"))} /></div>
              <Soon>Prise de rendez-vous selon la durée.</Soon>
            </div>
          ) : (
            <div className="cf-grid">
              <S p={p} n="taille" l="Taille" opts={listes.tailles} v={str(p, "taille") || String(a?.attributes.taille ?? "")} />
              <S p={p} n="couleur" l="Couleur" opts={listes.couleurs} v={str(p, "couleur") || String(a?.attributes.couleur ?? "")} />
              <p className="hint" style={{ gridColumn: "1 / -1" }}>Pour un stock par taille et couleur, active les dimensions : <a href="/app/parametres/societe/dimensions" target="_top">Dimensions et grilles →</a></p>
            </div>
          )}
        </fieldset>
        )}

        <div className="af-g3">
          <div>
            <fieldset>
              <legend>Classement</legend>
              <div className="cf-grid">
                {liste("rayon", "rayons", "Rayon")}
                {liste("famille", "familles", "Famille")}
                <LS n="sousFamille" l="Sous-famille" opts={sfOpts} value={cls.sousFamille} canAdd={canCreate} addOff={!cls.famille} addTitle={cls.famille ? `Créer une sous-famille de ${cls.famille}` : "Choisis d'abord une famille"}
                  onChange={(v) => setCls((c) => ({ ...c, sousFamille: v }))}
                  onAdd={() => setQuick({ kind: "sousFamille", famille: cls.famille })} />
                {liste("marque", "marques", "Marque")}
              </div>
            </fieldset>
            <fieldset style={{ marginTop: ".4rem" }}>
              <legend>Vente</legend>
              <div className="af-cases">
                <label className="chk"><input type="checkbox" name="active" defaultChecked={a?.active ?? true} /><span>Visible en caisse</span></label>
                <label className="chk"><input type="checkbox" name="suspendu" defaultChecked={p.suspendu === true} /><span>Suspension de la vente<small>Retiré de la caisse sans être supprimé</small></span></label>
                <label className="chk"><input type="checkbox" name="ferme" defaultChecked={p.ferme === true} /><span>Fermé<small>Article qui n&apos;est plus utilisé</small></span></label>
                <label className="chk"><input type="checkbox" name="invisibleWeb" defaultChecked={p.invisibleWeb === true} /><span>Invisible en vente en ligne<small className="soon-txt">Vente en ligne à venir</small></span></label>
              </div>
              <div className="cf-grid" style={{ marginTop: ".6rem" }}>
                <T p={p} n="supprimeLe" l="Supprimé le" type="date" />
              </div>
            </fieldset>
          </div>
          <div>
            <fieldset>
              <legend>Options de l&apos;article</legend>
              <div className="af-cases">
                {CASES.map((c) => (
                  <label key={c.key} className="chk">
                    {c.key === "tenuStock" ? (
                      <input type="checkbox" name="tenuStock" checked={tenuStock} disabled={!stockModule} onChange={(e) => setTenuStock(e.target.checked)} />
                    ) : (
                      <input type="checkbox" name={c.key} defaultChecked={flagOf(c.key)} />
                    )}
                    <span>{c.label}{c.applied ? (c.hint ? <small>{c.hint}</small> : null) : <small className="soon-txt">Enregistré, pris en compte plus tard</small>}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="cf-grid af-bas">
              <div className="field"><label htmlFor="a-comment">Commentaire</label><textarea id="a-comment" name="commentaire" rows={2} defaultValue={str(p, "commentaire")} /></div>
              <div className="field"><label htmlFor="a-mots">Mots-clés</label><input id="a-mots" name="motsCles" defaultValue={str(p, "motsCles")} placeholder="Séparés par des espaces" /></div>
            </div>
          </div>
          <div>
            <fieldset>
              <legend>Code-barres et fournisseur</legend>
              <div className="cf-grid">
                <div className="field wide">
                  <label htmlFor="a-ean">Code à barres</label>
                  <div className="af-inline">
                    <input id="a-ean" name="codeBarre" value={ean} onChange={(e) => setEan(e.target.value.trim())} inputMode="numeric" aria-invalid={!eanOk} />
                    <button type="button" className="btn btn-sm" onClick={() => { setEan(eanInterne(nextEan)); setEanType("EAN 13"); }} title="Créer un code EAN 13 interne au magasin">Générer</button>
                  </div>
                  {!eanOk && <small className="err-txt">Clé de contrôle incorrecte pour un {eanType}</small>}
                </div>
                <div className="field">
                  <label htmlFor="a-eantype">Type</label>
                  <select id="a-eantype" name="typeCodeBarre" value={eanType} onChange={(e) => setEanType(e.target.value)}>{BARCODE_TYPES.map((t) => <option key={t}>{t}</option>)}</select>
                </div>
                <S p={p} n="etiquette" l="Modèle d'étiquettes" opts={listes.etiquettes} />
                <div className="field">
                  <label htmlFor="a-fourn">Fournisseur principal</label>
                  <div className="af-inline">
                    <input id="a-fourn" name="fournisseur" list="af-suppliers" value={fourn} onChange={(e) => setFourn(e.target.value)} />
                    {canCreate && <button type="button" className="af-plus" onClick={() => setFicheFourn(true)} aria-label="Créer un fournisseur" title="Créer un fournisseur (fiche complète)"><Plus size={18} /></button>}
                  </div>
                  <datalist id="af-suppliers">{fournList.map((x) => <option key={x} value={x} />)}</datalist>
                </div>
                <div className="field">
                  <label htmlFor="a-remp">Article de remplacement</label>
                  <select id="a-remp" name="remplacement" defaultValue={str(p, "remplacement")}><option value="">— Aucun —</option>{others.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select>
                </div>
                <div className="field">
                  <label htmlFor="a-subst">Article de substitution</label>
                  <select id="a-subst" name="substitution" defaultValue={str(p, "substitution")}><option value="">— Aucun —</option>{others.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select>
                </div>
              </div>
            </fieldset>
            <fieldset style={{ marginTop: ".4rem" }}>
              <legend>Saison et collection</legend>
              <div className="cf-grid">
                {liste("saison", "saisons", "Saison")}
                {liste("collection", "collections", "Collection")}
              </div>
            </fieldset>
          </div>
        </div>
      </div>

      {/* ---------------- Tarification (GYL 10 déc. : « mieux organiser ») : achat | revient et marge | vente, puis le calcul en une ligne ---------------- */}
      <div hidden={tab !== "tarif"} data-tab="tarif" className="af-tarif">
        <div className="af-t3">
          <fieldset>
            <legend>Achat</legend>
            <div className="cf-grid af-1">
              <div className="field"><label htmlFor="a-cost">Prix d&apos;achat HT (€)</label><input id="a-cost" name="cost" inputMode="decimal" required={costRequired} value={cost} onChange={(e) => setCost(e.target.value)} /></div>
              <div className="field"><label>Dernier prix d&apos;achat HT</label><input value={p.dernierAchatCents != null ? `${eur(p.dernierAchatCents as number)} €` : "—"} disabled /></div>
              <div className="field"><label>Prix moyen pondéré</label><input value={pmp != null ? `${eur(pmp)} €` : "—"} disabled /></div>
              <div className="field"><label htmlFor="a-eco">Éco-participation HT (€)</label><input id="a-eco" name="eco" inputMode="decimal" defaultValue={eur(p.ecoCents as number | undefined)} /></div>
            </div>
            {tarifsFourn.length > 0 && (
              <table className="list af-tf">
                <thead><tr><th>Tarif fournisseur</th><th>Réf.</th><th className="num">PA HT</th></tr></thead>
                <tbody>{tarifsFourn.map(([f, t]) => <tr key={f}><td>{f}</td><td>{t.ref ?? ""}</td><td className="num">{t.paCents != null ? `${eur(t.paCents)} €` : "—"}</td></tr>)}</tbody>
              </table>
            )}
          </fieldset>

          <fieldset>
            <legend>Prix de revient</legend>
            <div className="cf-grid af-1">
              <div className="field"><label htmlFor="a-rev">Revient de base HT (€)</label><input id="a-rev" name="revient" inputMode="decimal" value={revient} onChange={(e) => setRevient(e.target.value)} placeholder="Achat + frais" /></div>
              <div className="field"><label>Dernier revient calculé</label><input value={p.dernierRevientCents != null ? `${eur(p.dernierRevientCents as number)} €` : "—"} disabled /></div>
              {p.dernierRevientCents != null && <div className="field"><label>Calculé le</label><input value={`${String(p.revientDate ?? "").split("-").reverse().join("/")}${p.revientRef ? ` · ${String(p.revientRef)}` : ""}`} disabled title={p.revientDetail ? String(p.revientDetail) : undefined} /></div>}
            </div>
          </fieldset>

          <fieldset>
            <legend>Vente</legend>
            <div className="cf-grid af-1">
              <div className="field">
                <label htmlFor="a-vat">TVA</label>
                <select id="a-vat" name="vatRate" value={vat} onChange={(e) => onVat(Number(e.target.value))}>{vatRates.map((r) => <option key={r.rate} value={r.rate}>{r.label}</option>)}</select>
              </div>
              <div className="field"><label htmlFor="a-ht">Prix de vente HT (€)</label><input id="a-ht" inputMode="decimal" value={ht} onChange={(e) => onHt(e.target.value)} /></div>
              <div className="field"><label htmlFor="a-ttc">Prix de vente TTC (€)</label><input id="a-ttc" name="price" required inputMode="decimal" value={ttc} onChange={(e) => onTtc(e.target.value)} /></div>
              <div className="field"><label htmlFor="a-remmax">Remise maximale (%)</label><input id="a-remmax" name="remiseMax" inputMode="decimal" defaultValue={str(p, "remiseMax")} placeholder="Sans limite" /></div>
            </div>
          </fieldset>
        </div>

        <fieldset className="af-chaine">
          <legend>Calcul du prix de vente</legend>
          <div className="af-flux">
            <div className="field">
              <label htmlFor="a-coefbase">Base</label>
              <select id="a-coefbase" name="coefBase" value={coefBase} onChange={(e) => setCoefBase(e.target.value)}><option value="achat">Prix d&apos;achat HT</option><option value="revient">Prix de revient HT</option></select>
            </div>
            <span className="af-op"><b>{baseCoef ? `${eur(baseCoef)} €` : "—"}</b></span>
            <span className="af-op">×</span>
            <div className="field"><label htmlFor="a-coef">Coefficient</label><input id="a-coef" name="coef" inputMode="decimal" value={coef} onChange={(e) => setCoef(e.target.value)} placeholder="Ex. 2,2" style={{ width: "5.5rem" }} /></div>
            <div className="field">
              <label htmlFor="a-arr">Arrondi TTC</label>
              <select id="a-arr" name="arrondi" value={arrondi} onChange={(e) => setArrondi(e.target.value)}>{ARRONDIS.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}</select>
            </div>
            <span className="af-op">=</span>
            <span className="af-op"><b>{prixPropose != null ? `${eur(prixPropose)} € TTC` : "—"}</b></span>
            <button type="button" className="btn btn-sm" onClick={calcule} disabled={prixPropose == null}>Appliquer</button>
            <label className="chk" style={{ margin: 0 }}><input type="checkbox" name="recalcAuto" defaultChecked={p.recalcAuto === true} /><span>Recalcul automatique à chaque réception</span></label>
          </div>
        </fieldset>

        <fieldset className={`af-chaine ${sousMin ? "af-alert" : ""}`}>
          <legend>Marge</legend>
          <div className="af-flux">
            <div className="field">
              <label htmlFor="a-msur">Calculée sur</label>
              <select id="a-msur" name="margeSur" value={margeSur} onChange={(e) => setMargeSur(e.target.value)}>
                <option value="achat">Prix d&apos;achat</option>
                <option value="pmp">Prix moyen pondéré</option>
                <option value="revient">Prix de revient</option>
              </select>
            </div>
            <span className="af-op">{costForMargin != null ? `${eur(costForMargin)} €` : "—"}</span>
            <div className="af-marge">
              <div><small>Marge HT</small><b>{m.marge == null ? "—" : `${eur(m.marge)} €`}</b></div>
              <div><small>Taux de marque</small><b>{pct(m.taux)}</b></div>
              <div><small>Taux de marge</small><b>{pct(m.marge != null && costForMargin ? (m.marge * 100) / costForMargin : null)}</b></div>
              <div><small>Coefficient réel</small><b>{m.coef == null ? "—" : m.coef.toFixed(2).replace(".", ",")}</b></div>
            </div>
            <div className="field"><label htmlFor="a-mmin">Marge mini (%)</label><input id="a-mmin" name="margeMin" inputMode="decimal" value={margeMin} onChange={(e) => setMargeMin(e.target.value)} style={{ width: "4.5rem" }} /></div>
            {sousMin && <span className="err-txt" role="alert">⚠ Sous le minimum ({margeMin} %)</span>}
          </div>
        </fieldset>

        <fieldset className="af-chaine">
          <legend>Conditions de vente</legend>
          <div className="cf-grid af-c4">
            <S p={p} n="unite" l="Unité de facturation" opts={listes.unites} v={str(p, "unite") || listes.unites[0] || ""} />
            <div className="field"><label htmlFor="a-qref">Prix pour une qté de</label><input id="a-qref" name="qteRef" inputMode="decimal" defaultValue={str(p, "qteRef") || "1"} /></div>
            <S p={p} n="categorieTarif" l="Catégorie de tarif" opts={listes.tarifs} />
            <div className="field"><label>Devise</label><input value="Euro (€)" disabled /></div>
            <div className="field">
              <label htmlFor="a-familleComptable">Famille comptable</label>
              <select id="a-familleComptable" name="familleComptable" defaultValue={str(p, "familleComptable")}>
                <option value="">{"<< Aucune >>"}</option>
                {famillesCompta.map((f) => <option key={f.code} value={f.code}>{f.code} · {f.label}</option>)}
              </select>
            </div>
          </div>
        </fieldset>
      </div>

      {/* ---------------- Caractéristiques ---------------- */}
      <div hidden={tab !== "refs"} data-tab="refs">
        <Referencement initial={lireReferences(p)} libres={codesLibres(p)} principal={fourn} setPrincipal={setFourn} />
      </div>

      <div hidden={tab !== "carac"} data-tab="carac">
        <div className="cf-cols">
          <fieldset>
            <legend>Caractéristiques</legend>
            <div className="cf-grid">
              {tenuStock && stockModule && variants.length > 0 && (
                <p className="hint" style={{ gridColumn: "1 / -1" }}>Stock suivi par article dimensionné : voir l&apos;onglet Articles dimensionnés.</p>
              )}
              {tenuStock && stockModule && !variants.length && !axesInit.length && (
                <div className="field"><label htmlFor="a-stock">Stock actuel</label><input id="a-stock" name="stock" inputMode="decimal" defaultValue={a?.stock ?? 0} /><small className="muted">Une modification crée un mouvement « ajustement »</small></div>
              )}
              <T p={p} n="dureeDlc" l="Durée de conservation (jours)" ph="Date de péremption = date d'achat + durée" />
              <T p={p} n="poids" l="Poids net (kg)" />
              <T p={p} n="contenance" l="Contenance / volume" ph="Ex. 75 cl" />
              <T p={p} n="conditionnement" l="Conditionnement (quantité par colis)" />
              <T p={p} n="origine" l="Pays d'origine" />
              {metier === "detail" && <T p={p} n="garantie" l="Garantie (mois)" />}
              {metier === "detail" && <T p={p} n="garantieTexte" l="Conditions de garantie propres à l'article" />}
              <T p={p} n="refFournisseur" l="Référence chez le fournisseur" />
              <T p={p} n="seuilAlerte" l="Seuil d'alerte de stock propre à l'article" ph="Celui de la société si vide" />
              <T p={p} n="seuilMaxi" l="Seuil d'alerte de stock maxi propre à l'article" ph="Celui de la société si vide" />
            </div>
          </fieldset>
          <fieldset>
            <legend>Propre à ton métier</legend>
            <CustomFieldInputs fields={customFields} values={a?.attributes ?? {}} />
            {!customFields.length && <p className="muted">Aucun autre champ pour ton métier.</p>}
            <Soon>Photo de l&apos;article et description longue.</Soon>
          </fieldset>
        </div>
      </div>

      {/* ---------------- Dimension (article générique) ---------------- */}
      {variants.length > 0 && (
        <div hidden={tab !== "decl"} data-tab="decl">
          <div className="dim-head">
            <div className="field"><label>Masque dimensions</label><input value={masqueLabel || "— Grilles au choix —"} disabled /></div>
            <label className="chk"><input type="checkbox" checked={detail} onChange={(e) => setDetail(e.target.checked)} /><span>Détail</span></label>
            <button type="button" className={`btn btn-sm ${param ? "btn-primary" : ""}`} onClick={() => setParam((x) => !x)} aria-expanded={param}>Paramétrage…</button>
          </div>
          <div hidden={!param} className="dim-param">
            <Declinaisons dims={dims} grilles={grilles} masques={masques} initial={axesInit} initialMasque={str(p, "masque")} initialExclus={exclusInit(p)} hasVariants canManage={canCreate} />
          </div>
          <DimensionsArticle variants={variants} noms={dims.noms.filter((_, i) => axesInit.some((x) => x.dim === i + 1))} parentPrice={eur(a?.priceCents)} parentPa={eur(a?.costCents)} nextEan={nextEan} stockModule={stockModule} detail={detail} />
        </div>
      )}

      {/* ---------------- Recette (métiers de la bouche) ---------------- */}
      {recette && (
        <div hidden={tab !== "recette"} data-tab="recette">
          <RecetteEditor {...recette} vatRate={vat} prixTtc={ttc} onPrix={onTtc} />
        </div>
      )}

      {/* ---------------- Informations ---------------- */}
      <div hidden={tab !== "infos"} data-tab="infos">
        {a ? (
          <>
            <div className="af-marge af-stats">
              <div><small>Quantité vendue (12 mois)</small><b>{stats ? String(stats.qty).replace(".", ",") : "0"}</b></div>
              <div><small>Chiffre d&apos;affaires TTC (12 mois)</small><b>{eur(stats?.totalCents ?? 0)} €</b></div>
              <div><small>Tickets</small><b>{stats?.tickets ?? 0}</b></div>
              <div><small>Dernière vente</small><b>{stats?.last || "—"}</b></div>
              <div><small>Stock</small><b>{a.stock ?? "non suivi"}</b></div>
            </div>
            <p className="audit">Créé le {a.createdAt}{a.createdBy ? ` par ${a.createdBy}` : ""}{a.updatedAt ? ` · Modifié le ${a.updatedAt}${a.updatedBy ? ` par ${a.updatedBy}` : ""}` : ""}</p>
          </>
        ) : (
          <p className="muted">Les informations apparaîtront après l&apos;enregistrement de l&apos;article.</p>
        )}
        <Soon>Historique des prix et des modifications.</Soon>
      </div>

      </div>

      {formErr && <p className="err-box" role="alert">⚠ {formErr}</p>}
      <div className="row" style={{ marginTop: "1rem" }}>
        <button className="btn btn-primary">Enregistrer</button>
        {variants.length > 0 && (
          <label className="chk af-propager"><input type="checkbox" name="propager" value="1" defaultChecked /><span>Reporter les modifications sur les {variants.length} articles dimensionnés<small>Libellé, classification, TVA, prix (sauf prix propres)… Décoche pour ne modifier que le générique.</small></span></label>
        )}
      </div>
      {ficheFourn && <FicheWindow win={{ href: "/app/data/fournisseurs/fiche?choix=1", title: "Nouveau fournisseur" }} onClose={() => setFicheFourn(false)} />}
      {quick && (
        <QuickAdd
          q={quick}
          onClose={() => setQuick(null)}
          onCreated={(v) => {
            if (quick.kind === "liste") {
              const { key, field } = quick;
              setOpts((o) => ({ ...o, [key]: o[key].includes(v) ? o[key] : [...o[key], v] }));
              setCls((c) => ({ ...c, [field]: v }));
            } else if (quick.kind === "sousFamille") {
              const { famille } = quick;
              setSfList((l) => (l.some((x) => x.famille === famille && x.value === v) ? l.map((x) => (x.famille === famille && x.value === v ? { ...x, active: true } : x)) : [...l, { famille, value: v, active: true }]));
              setCls((c) => ({ ...c, sousFamille: v }));
            } else {
              setFournList((l) => (l.includes(v) ? l : [...l, v].sort((x, y) => x.localeCompare(y, "fr"))));
              setFourn(v);
            }
            setQuick(null);
          }}
        />
      )}
    </form>
  );
}
