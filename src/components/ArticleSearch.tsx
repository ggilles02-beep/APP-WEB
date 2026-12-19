"use client";

import { ecrirePreference, lirePreference } from "@/app/app/preferences-actions";
import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Download, Save, Search, Trash2, X } from "lucide-react";
import type { ArticleRow, SearchConf } from "@/lib/recherche";
import { hasDimCrit, matchDims } from "@/lib/dimcrit";
import { DimSelects } from "@/components/DimSelects";
import { TableauColonnes, type ColDef, type LigneT } from "@/components/TableauColonnes";
import { ZoneAjustee } from "@/components/ZoneAjustee";

type C = Record<string, string>;
const VIDE: C = {};
const TABS = [["std", "Standards"], ["comp", "Compléments"], ["carac", "Caractéristiques"], ["dim", "Dimensions"], ["adv", "Avancés"]] as const;
type Tab = (typeof TABS)[number][0];
const eur = (c: number | null) => (c == null ? "—" : (c / 100).toFixed(2).replace(".", ",") + " €");
const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));
const has = (hay: string, needle: string) => hay.toLowerCase().includes(needle.trim().toLowerCase());
const STORE = "recherches_articles";

/** Filtre multicritère (onglets Standards, Compléments, Caractéristiques, Dimensions, Avancés). */
export function filtrer(rows: ArticleRow[], c: C): ArticleRow[] {
  const dimSet = hasDimCrit(c);
  const grouper = c.grouper === "1";
  const detail = !grouper && (c.voirDecl === "1" || dimSet || !!c.ean);
  // Regroupé par générique avec critère de dimension : le générique remonte s'il a des articles dimensionnés qui répondent,
  // avec le stock de ces seuls articles (ex. stock du T-shirt en M / Noir).
  let match: Map<string, { n: number; stock: number | null }> | null = null;
  if (grouper && dimSet) {
    match = new Map();
    for (const r of rows) if (r.parentId && r.active && matchDims(r, c)) {
      const m = match.get(r.parentId) ?? { n: 0, stock: null };
      match.set(r.parentId, { n: m.n + 1, stock: r.stock === null ? m.stock : (m.stock ?? 0) + r.stock });
    }
  }
  const src = match ? rows.filter((r) => match!.has(r.id)).map((r) => ({ ...r, stock: match!.get(r.id)!.stock, nbMatch: match!.get(r.id)!.n })) : rows;
  return src.filter((r) => {
    // Niveau : génériques (et articles simples) ou articles dimensionnés
    if (detail ? r.nbDecl > 0 : !!r.parentId) return false;
    if (!match && dimSet && !matchDims(r, c)) return false;
    if (c.code && !has(r.sku, c.code)) return false;
    if (c.libelle && !has(r.name, c.libelle)) return false;
    if (c.ean && !r.codes.some((x) => x.startsWith(c.ean.trim()))) return false;
    if (c.texte && !c.texte.toLowerCase().split(/\s+/).filter(Boolean).every((w) => has(`${r.sku} ${r.name} ${r.motsCles} ${r.marque} ${r.famille} ${r.rayon}`, w))) return false;
    if (c.fournisseur && !has(r.fournisseur, c.fournisseur)) return false;
    for (const k of ["type", "collection", "rayon", "famille", "sousFamille", "saison", "marque", "categoryId", "nature", "division", "unite", "tarif"] as const) if (c[k] && r[k] !== c[k]) return false;
    if (c.origine && !has(r.origine, c.origine)) return false;
    const pmin = num(c.prixMin ?? ""), pmax = num(c.prixMax ?? "");
    if (pmin != null && r.priceCents < pmin * 100) return false;
    if (pmax != null && r.priceCents > pmax * 100) return false;
    if (c.stock === "dispo" && !((r.stock ?? 0) > 0)) return false;
    if (c.stock === "nul" && !(r.stock !== null && r.stock <= 0)) return false;
    if (c.stock === "alerte" && !(r.stock !== null && r.stock <= r.seuil)) return false;
    if (c.stock === "nonsuivi" && r.stock !== null) return false;
    if (c.creeDu && r.created < c.creeDu) return false;
    if (c.creeAu && r.created > c.creeAu) return false;
    if (c.modifDu && r.updated < c.modifDu) return false;
    if (c.statut === "vente" && !r.enVente) return false;
    if (c.statut === "hors" && r.enVente) return false;
    if (c.decl === "oui" && !(r.nbDecl > 0 || r.parentId)) return false;
    if (c.decl === "non" && (r.nbDecl > 0 || r.parentId)) return false;
    for (const k of ["suspendu", "ferme", "temporaire"] as const) {
      if (c[k] === "oui" && !r[k]) return false;
      if (c[k] === "non" && r[k]) return false;
    }
    return true;
  });
}

function Sel({ id, label, value, onChange, opts, all = "<< Tous >>" }: { id: string; label: string; value: string; onChange: (v: string) => void; opts: (string | { v: string; l: string })[]; all?: string }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{all}</option>
        {opts.map((o) => (typeof o === "string" ? <option key={o} value={o}>{o}</option> : <option key={o.v} value={o.v}>{o.l}</option>))}
      </select>
    </div>
  );
}

export function ArticleSearch({
  rows, conf, mode, onPick, showStock = true, autoFocus = false, colonnes, initialCols,
}: {
  /** Liste de gestion : colonnes à choisir, déplacer et ajuster (comme le Stock). */
  colonnes?: ColDef[];
  initialCols?: string[];
  rows: ArticleRow[];
  conf: SearchConf;
  mode: "gestion" | "caisse";
  onPick?: (r: ArticleRow) => void;
  showStock?: boolean;
  autoFocus?: boolean;
}) {
  const [c, setC] = useState<C>(VIDE);
  const [tab, setTab] = useState<Tab>("std");
  const [open, setOpen] = useState(true);
  const [sort, setSort] = useState<{ k: keyof ArticleRow; d: 1 | -1 }>({ k: "name", d: 1 });
  const [saved, setSaved] = useState<{ name: string; c: C }[]>([]);
  const [ouverts, setOuverts] = useState<Set<string>>(new Set());
  const enfants = useMemo(() => {
    const m = new Map<string, ArticleRow[]>();
    for (const r of rows) if (r.parentId) m.set(r.parentId, [...(m.get(r.parentId) ?? []), r]);
    return m;
  }, [rows]);
  const basculer = (id: string) => setOuverts((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  // Recherches enregistrées : en base, propres à l'utilisateur (retrouvées sur tous ses postes).
  useEffect(() => {
    lirePreference(STORE).then((v) => {
      if (Array.isArray(v)) setSaved(v as { name: string; c: C }[]);
      else { try { const old = JSON.parse(localStorage.getItem(STORE) ?? "[]"); if (Array.isArray(old) && old.length) { setSaved(old); ecrirePreference(STORE, old); } } catch { /* rien */ } }
      localStorage.removeItem(STORE);
    }).catch(() => {});
  }, []);
  const set = (k: string) => (v: string) => setC((x) => ({ ...x, [k]: v }));
  const inp = (k: string) => ({ id: `rc-${k}`, value: c[k] ?? "", onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(k)(e.target.value) });

  const res = useMemo(() => {
    const out = filtrer(rows, c);
    const k = sort.k;
    return out.sort((a, b) => {
      const x = a[k] ?? "", y = b[k] ?? "";
      return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "fr", { numeric: true })) * sort.d;
    });
  }, [rows, c, sort]);
  const nbCrit = Object.values(c).filter(Boolean).length;
  const head = (k: keyof ArticleRow, l: string, cls = "") => (
    <th className={`sortable ${cls}`} onClick={() => setSort((s) => ({ k, d: s.k === k ? (s.d === 1 ? -1 : 1) : 1 }))} aria-sort={sort.k === k ? (sort.d === 1 ? "ascending" : "descending") : "none"}>
      {l}{sort.k === k && (sort.d === 1 ? <ArrowUp size={13} /> : <ArrowDown size={13} />)}
    </th>
  );

  /** Cellules d'un article pour le tableau à colonnes choisies (mêmes clés que colonnesArticle + prix et stock). */
  const cellules = (a: ArticleRow): LigneT => {
    const c2: Record<string, string> = {
      code: a.sku || "—", ean: a.nbDecl > 0 ? "" : a.codes[0] ?? "", autres: a.codes.slice(1).join(" "),
      name: `${a.designation || a.name}${a.nbDecl > 0 ? ` (${a.nbMatch != null ? `${a.nbMatch}/${a.nbDecl}` : a.nbDecl} art. dim.)` : ""}${a.enVente ? "" : " · hors vente"}`,
      type: a.typeLabel, cat: a.category, rayon: a.rayon, famille: a.famille, sousFamille: a.sousFamille, marque: a.marque, saison: a.saison, collection: a.collection,
      fournisseur: a.fournisseur, unite: a.unite, codeCat: a.codeCategorie, codeRayon: a.codeRayon, codeFamille: a.codeFamille, codeSousFamille: a.codeSousFamille,
      pv: eur(a.priceCents), cout: a.costCents == null ? "" : eur(a.costCents), revient: a.revientCents == null ? "" : eur(a.revientCents), tva: `${(a.vatRate / 100).toFixed(2).replace(".", ",")} %`,
      stock: a.stock == null ? "—" : String(a.stock), seuil: a.seuil ? String(a.seuil) : "", nature: a.nature, division: a.division, origine: a.origine, tarif: a.tarif, motsCles: a.motsCles,
      cree: a.created, modifie: a.updated,
    };
    for (let i = 1; i <= conf.dims.nb; i++) { c2[`dim${i}`] = a.dimVals[i] ?? ""; c2[`dimc${i}`] = a.dimCodes[i] ?? ""; }
    return { id: a.id, href: `/app/articles/fiche?id=${a.parentId ?? a.id}${a.parentId ? "&tab=declinaisons" : ""}`, cells: c2, tons: a.stock !== null && a.stock <= 0 ? { stock: "#dc2626" } : undefined };
  };
  const tableau = useMemo(() => {
    if (!colonnes) return null;
    const parents = res.slice(0, 300);
    const lignes = parents.map(cellules);
    const fils: Record<string, LigneT[]> = {};
    for (const r of parents) if (r.nbDecl > 0) fils[r.id] = (enfants.get(r.id) ?? []).filter((k) => k.active && (!hasDimCrit(c) || matchDims(k, c))).map(cellules);
    return { lignes, fils };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colonnes, res, enfants, c]);

  const exporter = () => {
    const cols: [string, (r: ArticleRow) => string | number][] = [
      ["Code", (r) => r.sku], ["Libellé", (r) => r.name], ["Codes-barres", (r) => r.codes.join(" ")], ["Rayon", (r) => r.rayon], ["Famille", (r) => r.famille],
      ["Sous-famille", (r) => r.sousFamille], ["Saison", (r) => r.saison], ["Marque", (r) => r.marque], ["Collection", (r) => r.collection], ["Fournisseur", (r) => r.fournisseur], ["Prix TTC", (r) => (r.priceCents / 100).toFixed(2).replace(".", ",")],
      ["Stock", (r) => r.stock ?? ""], ["En vente", (r) => (r.enVente ? "oui" : "non")],
    ];
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const csv = "﻿" + [cols.map((x) => esc(x[0])).join(";"), ...res.map((r) => cols.map((x) => esc(x[1](r))).join(";"))].join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `articles-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const memoriser = () => {
    const name = window.prompt("Nom de cette recherche", "Ma recherche")?.trim();
    if (!name) return;
    const next = [...saved.filter((x) => x.name !== name), { name, c }].slice(-12);
    setSaved(next);
    ecrirePreference(STORE, next).catch(() => {});
  };
  const oublier = (name: string) => { const next = saved.filter((x) => x.name !== name); setSaved(next); ecrirePreference(STORE, next).catch(() => {}); };
  // Valeurs des listes de Paramètres, plus celles déjà utilisées par des articles.
  const L = useMemo(() => {
    const u = (k: keyof ArticleRow, base: string[]) => [...new Set([...base, ...rows.map((r) => String(r[k] ?? "")).filter(Boolean)])];
    const l = conf.listes;
    return {
      ...l, collections: u("collection", l.collections), rayons: u("rayon", l.rayons), familles: u("famille", l.familles), saisons: u("saison", l.saisons ?? []),
      marques: u("marque", l.marques), divisions: u("division", l.divisions), unites: u("unite", l.unites), tarifs: u("tarif", l.tarifs),
    };
  }, [rows, conf.listes]);
  // Sous-familles des articles (de la famille choisie, s'il y en a une).
  const sousFamilles = useMemo(() => [...new Set(rows.filter((r) => !c.famille || r.famille === c.famille).map((r) => r.sousFamille).filter(Boolean))].sort((x, y) => x.localeCompare(y, "fr")), [rows, c.famille]);
  const tabs = TABS.filter(([k]) => k !== "dim" || conf.dims.actif);

  return (
    <div className={`rs rs-${mode}`}>
      <div className="rs-bar">
        <div className="rs-quick">
          <Search size={18} />
          <input placeholder="Code, libellé, code-barres…" aria-label="Recherche article" value={c.texte ?? ""} autoFocus={autoFocus}
            onChange={(e) => { const v = e.target.value; const r = rows.find((x) => x.codes.includes(v.trim())); setC((x) => (r ? { ...x, texte: "", ean: v.trim() } : { ...x, texte: v })); }} />
        </div>
        <button type="button" className="btn btn-sm" onClick={() => setOpen(!open)} aria-expanded={open}>Critères{nbCrit ? ` (${nbCrit})` : ""}</button>
        {nbCrit > 0 && <button type="button" className="btn btn-sm" onClick={() => setC(VIDE)}><X size={15} /> Effacer</button>}
        {mode === "gestion" && <button type="button" className="btn btn-sm" onClick={memoriser} disabled={!nbCrit}><Save size={15} /> Mémoriser</button>}
        {mode === "gestion" && <button type="button" className="btn btn-sm" onClick={exporter}><Download size={15} /> Exporter</button>}
        {saved.length > 0 && mode === "gestion" && saved.map((x) => (
          <span key={x.name} className="chip rs-chip">
            <button type="button" onClick={() => setC(x.c)}>{x.name}</button>
            <button type="button" className="rs-del" onClick={() => oublier(x.name)} aria-label={`Oublier ${x.name}`}><Trash2 size={12} /></button>
          </span>
        ))}
      </div>
      {open && (
        <div className="rs-crit">
          <div className="tabs" role="tablist">
            {tabs.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={`tab ${tab === k ? "on" : ""}`} onClick={() => setTab(k)}>{l}</button>)}
          </div>
          {tab === "std" && (
            <div className="rs-grid">
              <div className="field"><label htmlFor="rc-code">Code</label><input {...inp("code")} /></div>
              <div className="field"><label htmlFor="rc-libelle">Libellé</label><input {...inp("libelle")} /></div>
              <div className="field"><label htmlFor="rc-ean">Code à barres</label><input {...inp("ean")} inputMode="numeric" /></div>
              <div className="field"><label htmlFor="rc-fournisseur">Fournisseur</label><input {...inp("fournisseur")} list="rc-fourn" /><datalist id="rc-fourn">{conf.suppliers.map((x) => <option key={x} value={x} />)}</datalist></div>
              <Sel id="rc-type" label="Type d'article" value={c.type ?? ""} onChange={set("type")} opts={conf.types.map((t) => ({ v: t.key, l: t.label }))} />
              <Sel id="rc-collection" label="Collection" value={c.collection ?? ""} onChange={set("collection")} opts={L.collections} />
              <Sel id="rc-saison" label="Saison" value={c.saison ?? ""} onChange={set("saison")} opts={L.saisons} all="<< Toutes >>" />
              <Sel id="rc-rayon" label="Rayon" value={c.rayon ?? ""} onChange={set("rayon")} opts={L.rayons} />
              <Sel id="rc-famille" label="Famille" value={c.famille ?? ""} onChange={set("famille")} opts={L.familles} />
              <Sel id="rc-sousFamille" label="Sous-famille" value={c.sousFamille ?? ""} onChange={set("sousFamille")} opts={sousFamilles} all="<< Toutes >>" />
              <Sel id="rc-marque" label="Marque" value={c.marque ?? ""} onChange={set("marque")} opts={L.marques} />
              <Sel id="rc-cat" label="Catégorie (caisse)" value={c.categoryId ?? ""} onChange={set("categoryId")} opts={conf.categories.map((x) => ({ v: x.id, l: x.name }))} all="<< Toutes >>" />
            </div>
          )}
          {tab === "comp" && (
            <div className="rs-grid">
              <div className="field"><label htmlFor="rc-prixMin">Prix TTC de (€)</label><input {...inp("prixMin")} inputMode="decimal" /></div>
              <div className="field"><label htmlFor="rc-prixMax">à (€)</label><input {...inp("prixMax")} inputMode="decimal" /></div>
              <Sel id="rc-stock" label="Stock" value={c.stock ?? ""} onChange={set("stock")} opts={[{ v: "dispo", l: "En stock" }, { v: "alerte", l: "Au seuil d'alerte ou en dessous" }, { v: "nul", l: "Nul ou négatif" }, { v: "nonsuivi", l: "Non suivi" }]} all="<< Tous >>" />
              <Sel id="rc-statut" label="Statut" value={c.statut ?? ""} onChange={set("statut")} opts={[{ v: "vente", l: "En vente" }, { v: "hors", l: "Hors vente (masqué, suspendu, fermé, supprimé)" }]} />
              <div className="field"><label htmlFor="rc-creeDu">Créé du</label><input {...inp("creeDu")} type="date" /></div>
              <div className="field"><label htmlFor="rc-creeAu">au</label><input {...inp("creeAu")} type="date" /></div>
              <div className="field"><label htmlFor="rc-modifDu">Modifié depuis le</label><input {...inp("modifDu")} type="date" /></div>
            </div>
          )}
          {tab === "carac" && (
            <div className="rs-grid">
              <Sel id="rc-nature" label="Nature" value={c.nature ?? ""} onChange={set("nature")} opts={[...new Set(rows.map((r) => r.nature).filter(Boolean))]} all="<< Toutes >>" />
              <Sel id="rc-division" label="Division commerciale" value={c.division ?? ""} onChange={set("division")} opts={L.divisions} all="<< Toutes >>" />
              <Sel id="rc-unite" label="Unité de facturation" value={c.unite ?? ""} onChange={set("unite")} opts={L.unites} all="<< Toutes >>" />
              <Sel id="rc-tarif" label="Catégorie de tarif" value={c.tarif ?? ""} onChange={set("tarif")} opts={L.tarifs} all="<< Toutes >>" />
              <div className="field"><label htmlFor="rc-origine">Pays d&apos;origine</label><input {...inp("origine")} /></div>
            </div>
          )}
          {tab === "dim" && conf.dims.actif && (
            <div className="rs-grid">
              <DimSelects opts={conf.dimOpts} values={c} idPrefix="rc" onChange={(k, v) => setC((x) => {
                const n = { ...x, [k]: v };
                // Un nouveau masque efface les valeurs des dimensions qu'il ne contient pas.
                const m = conf.dimOpts.masques.find((y) => y.code === n.masque);
                if (k === "masque" && m) for (const d of [1, 2, 3, 4, 5, 6]) if (!m.dims.includes(d)) delete n[`dim${d}`];
                return n;
              })} />
              <Sel id="rc-grouper" label="Résultat" value={c.grouper ?? ""} onChange={set("grouper")} all="Un article par ligne" opts={[{ v: "1", l: "Regroupé par article générique" }]} />
              <label className="chk"><input type="checkbox" checked={c.voirDecl === "1"} onChange={(e) => set("voirDecl")(e.target.checked ? "1" : "")} /><span>Toujours afficher les articles dimensionnés<small>Une ligne par taille, couleur… même sans critère de dimension</small></span></label>
            </div>
          )}
          {tab === "adv" && (
            <div className="rs-grid">
              {conf.dims.actif && <Sel id="rc-decl" label="Article générique" value={c.decl ?? ""} onChange={set("decl")} opts={[{ v: "oui", l: "Oui" }, { v: "non", l: "Non" }]} />}
              <Sel id="rc-suspendu" label="Vente suspendue" value={c.suspendu ?? ""} onChange={set("suspendu")} opts={[{ v: "oui", l: "Oui" }, { v: "non", l: "Non" }]} />
              <Sel id="rc-ferme" label="Fermé" value={c.ferme ?? ""} onChange={set("ferme")} opts={[{ v: "oui", l: "Oui" }, { v: "non", l: "Non" }]} />
              <Sel id="rc-temporaire" label="Article temporaire" value={c.temporaire ?? ""} onChange={set("temporaire")} opts={[{ v: "oui", l: "Oui" }, { v: "non", l: "Non" }]} />
              <Sel id="rc-stock2" label="Stock nul" value={c.stock === "nul" ? "oui" : ""} onChange={(v) => set("stock")(v ? "nul" : "")} opts={[{ v: "oui", l: "Oui" }]} />
            </div>
          )}
        </div>
      )}

      {!(tableau && colonnes && initialCols) && <div className="rs-count">{res.length} article{res.length > 1 ? "s" : ""}{res.length > 300 ? " (300 premiers affichés)" : ""}</div>}
      {tableau && colonnes && initialCols ? (
        <ZoneAjustee reserve={16}><TableauColonnes tableId="tbl-articles" colonnes={colonnes} lignes={tableau.lignes} enfants={tableau.fils} initial={initialCols} lienCle="name" titre="Articles" gauche={`${res.length} article${res.length > 1 ? "s" : ""}${res.length > 300 ? " (300 premiers affichés)" : ""}`} vide="Aucun article ne correspond à ces critères." /></ZoneAjustee>
      ) : (
      <div className="rs-table">
        <table className="list">
          <thead>
            <tr>
              {head("sku", "Code")}{head("name", "Libellé")}<th>Code-barres</th>{head("rayon", "Rayon")}{head("famille", "Famille")}{head("marque", "Marque")}
              {head("priceCents", "Prix TTC", "num")}{showStock && head("stock", "Stock", "num")}{mode === "caisse" && <th />}
            </tr>
          </thead>
          <tbody>
            {res.slice(0, 300).map((r) => {
              const ligne = (x: ArticleRow, fils = false) => {
                const label = <>{x.name}{x.nbDecl > 0 && <span className="badge" style={{ marginLeft: ".35rem" }} title="Article générique : nombre d'articles dimensionnés">{x.nbMatch != null ? `${x.nbMatch}/${x.nbDecl}` : x.nbDecl} art. dim.</span>}{!x.enVente && <small className="muted"> · hors vente</small>}</>;
                const ouvert = ouverts.has(x.id);
                return (
                  <tr key={x.id} style={{ opacity: x.enVente ? 1 : 0.55 }} className={`${mode === "caisse" ? "rs-pick" : ""} ${fils ? "rs-fils" : ""}`} onClick={mode === "caisse" && x.enVente ? () => onPick?.(x) : undefined}>
                    <td className="muted">
                      {x.nbDecl > 0 && !fils ? (
                        <button type="button" className="rs-tree" aria-expanded={ouvert} aria-label={`${ouvert ? "Masquer" : "Voir"} les articles dimensionnés de ${x.name}`} onClick={(e) => { e.stopPropagation(); basculer(x.id); }}>{ouvert ? "▾" : "▸"}</button>
                      ) : <span className="rs-tree-sp">{fils ? "└" : ""}</span>}
                      {x.sku || "—"}
                    </td>
                    <td>{mode === "gestion" ? <a href={`/app/articles/fiche?id=${x.parentId ?? x.id}${x.parentId ? "&tab=declinaisons" : ""}`}>{label}</a> : label}</td>
                    <td className="muted">{x.nbDecl > 0 ? "" : x.codes[0] ?? ""}</td>
                    <td>{x.rayon}</td><td>{x.famille}</td><td>{x.marque}</td>
                    <td className="num">{eur(x.priceCents)}</td>
                    {showStock && <td className={`num ${x.stock !== null && x.stock <= 0 ? "neg" : ""}`}>{x.stock ?? "—"}</td>}
                    {mode === "caisse" && <td className="num">{x.enVente && <button type="button" className="btn btn-sm btn-primary">{x.nbDecl ? "Choisir" : "Ajouter"}</button>}</td>}
                  </tr>
                );
              };
              const fils = ouverts.has(r.id) && r.nbDecl > 0 ? (enfants.get(r.id) ?? []).filter((k) => k.active && (!hasDimCrit(c) || matchDims(k, c))) : [];
              return [ligne(r), ...fils.map((k) => ligne(k, true))];
            })}
            {!res.length && <tr><td colSpan={9} className="muted">Aucun article ne correspond à ces critères.</td></tr>}
          </tbody>
        </table>
      </div>
      )}
    </div>
  );
}
