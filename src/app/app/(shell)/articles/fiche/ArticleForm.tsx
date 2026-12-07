"use client";

import { useMemo, useState, useTransition } from "react";
import { Plus, X } from "lucide-react";
import { creerFournisseur, creerValeurListe } from "../listes-actions";
import type { CustomField } from "@/lib/metiers";
import { CustomFieldInputs } from "@/components/CustomFieldInputs";
import { ARRONDIS, BARCODE_TYPES, CASES, NATURES, eanInterne, eanValide, htFromTtc, marge, prixCalcule, type ArticleProfile } from "@/lib/articles";

type Listes = Record<"rayons" | "familles" | "marques" | "collections" | "divisions" | "tailles" | "couleurs" | "etiquettes" | "tarifs" | "unites", string[]>;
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
export type Variante = { id: string; values: string[]; sku: string; ean: string; autres: string; prix: string; stock: number | null; active: boolean };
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
function LS({ n, l, opts, value, onChange, onAdd, canAdd }: { n: string; l: string; opts: string[]; value: string; onChange: (v: string) => void; onAdd: () => void; canAdd: boolean }) {
  const all = value && !opts.includes(value) ? [value, ...opts] : opts;
  return (
    <div className="field">
      <label htmlFor={`a-${n}`}>{l}</label>
      <div className="af-inline">
        <select id={`a-${n}`} name={n} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">{"<< Aucun >>"}</option>
          {all.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
        {canAdd && <button type="button" className="af-plus" onClick={onAdd} aria-label={`Créer : ${l.toLowerCase()}`} title={`Créer : ${l.toLowerCase()}`}><Plus size={18} /></button>}
      </div>
    </div>
  );
}

type Quick = { kind: "liste"; key: "rayons" | "familles" | "marques" | "collections"; field: string; label: string } | { kind: "fournisseur" };

/** Petite fenêtre de création rapide : n'envoie pas le formulaire de la fiche, la saisie en cours est conservée. */
function QuickAdd({ q, onClose, onCreated }: { q: Quick; onClose: () => void; onCreated: (v: string) => void }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState("");
  const [d, setD] = useState({ code: "", libelle: "", name: "", contact: "", email: "", phone: "", delai: "" });
  const set = (k: keyof typeof d) => (e: React.ChangeEvent<HTMLInputElement>) => setD({ ...d, [k]: e.target.value });
  const submit = () => {
    setErr("");
    start(async () => {
      const r = q.kind === "liste" ? await creerValeurListe(q.key, d.code, d.libelle) : await creerFournisseur({ code: d.code, name: d.name, contact: d.contact, email: d.email, phone: d.phone, delai: d.delai });
      if (r.ok) onCreated(r.value);
      else setErr(r.error);
    });
  };
  const title = q.kind === "liste" ? `Nouveau : ${q.label.toLowerCase()}` : "Nouveau fournisseur";
  return (
    <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && onClose()} onKeyDown={(e) => { if (e.key === "Escape") onClose(); if (e.key === "Enter") { e.preventDefault(); submit(); } }}>
      <div className="modal af-quick" role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head"><h2>{title}</h2><button type="button" className="icon-btn" onClick={onClose} aria-label="Fermer"><X size={20} /></button></div>
        {q.kind === "liste" ? (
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
        <p className="hint">La liste complète se gère dans Paramètres &gt; Administration.</p>
      </div>
    </div>
  );
}

/** Choix des grilles et des valeurs, dimension par dimension, avec le nombre de combinaisons. */
function Declinaisons({ dims, grilles, initial, hasVariants }: { dims: DimConf; grilles: GrilleConf[]; initial: AxeSel[]; hasVariants: boolean }) {
  const [axes, setAxes] = useState<Record<number, AxeSel>>(() => Object.fromEntries(initial.map((a) => [a.dim, a])));
  const [shown, setShown] = useState(() => Math.max(1, ...initial.map((a) => a.dim)));
  const used = Object.values(axes).filter((a) => a.grille && a.values.length);
  const count = used.length ? used.reduce((n, a) => n * a.values.length, 1) : 0;
  const choose = (dim: number, code: string) => {
    const g = grilles.find((x) => x.code === code);
    setAxes((x) => ({ ...x, [dim]: { dim, grille: code, values: g ? [...g.values] : [] } }));
  };
  const toggle = (dim: number, v: string) =>
    setAxes((x) => {
      const a = x[dim];
      const g = grilles.find((y) => y.code === a.grille)!;
      const vals = a.values.includes(v) ? a.values.filter((y) => y !== v) : g.values.filter((y) => y === v || a.values.includes(y));
      return { ...x, [dim]: { ...a, values: vals } };
    });
  return (
    <div className="decl">
      {Array.from({ length: shown }, (_, i) => i + 1).map((dim) => {
        const a = axes[dim];
        const g = grilles.find((x) => x.code === a?.grille);
        const offer = grilles.filter((x) => x.dim === dim);
        return (
          <div key={dim} className="decl-row">
            <div className="field">
              <label htmlFor={`dim-${dim}`}>{dims.noms[dim - 1]}</label>
              <select id={`dim-${dim}`} name={`dim_grille_${dim}`} value={a?.grille ?? ""} onChange={(e) => choose(dim, e.target.value)}>
                <option value="">— Pas de {dims.noms[dim - 1].toLowerCase()} —</option>
                {(offer.length ? offer : grilles).map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}
              </select>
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
          </div>
        );
      })}
      <div className="decl-foot">
        {shown < dims.nb && <button type="button" className="btn btn-sm" onClick={() => setShown(shown + 1)}>+ {dims.noms[shown]}</button>}
        <span className={`decl-count ${count > 500 ? "bad" : count > 100 ? "warn" : ""}`}>
          {count ? `${count} combinaison${count > 1 ? "s" : ""}` : "Aucune combinaison"}
          {count > 500 ? " : trop pour un article (500 au maximum)" : count > 100 ? " : c'est beaucoup, vérifie les valeurs cochées" : ""}
        </span>
        <button className="btn btn-primary btn-sm" name="action" value="generer" disabled={!count || count > 500}>
          {hasVariants ? "Mettre à jour les déclinaisons" : "Générer les déclinaisons"}
        </button>
      </div>
      <p className="hint">Chaque combinaison devient une déclinaison avec son propre code-barres (EAN 13 créé automatiquement), son stock et, si besoin, son prix. Une valeur décochée désactive la déclinaison sans effacer son historique.</p>
    </div>
  );
}

/** Tableau des déclinaisons : codes-barres (plusieurs possibles), prix propre, stock, actif. */
function TableDeclinaisons({ variants, noms, nbAxes, parentPrice, nextEan, stockModule }: { variants: Variante[]; noms: string[]; nbAxes: number; parentPrice: string; nextEan: number; stockModule: boolean }) {
  const [eans, setEans] = useState(() => variants.map((v) => v.ean));
  const fill = () => { let n = nextEan; setEans((e) => e.map((x) => x || eanInterne(n++))); };
  return (
    <>
      <div className="row" style={{ marginBottom: ".6rem" }}>
        <p className="muted" style={{ margin: 0, flex: 1 }}>{variants.length} déclinaison(s). Prix vide = prix de la référence ({parentPrice} €). Autres codes : ancien code, code fournisseur… séparés par des espaces ; tous sont reconnus au scan en caisse.</p>
        <button type="button" className="btn btn-sm" onClick={fill}>Créer les codes-barres manquants</button>
      </div>
      <div className="lines-ed">
        <table className="list decl-table">
          <thead>
            <tr>
              {noms.slice(0, nbAxes).map((n) => <th key={n}>{n}</th>)}
              <th>Code article</th><th>Code-barres</th><th>Autres codes</th><th className="num">Prix TTC (€)</th>{stockModule && <th className="num">Stock</th>}<th>Actif</th>
            </tr>
          </thead>
          <tbody>
            {variants.map((v, i) => (
              <tr key={v.id} style={{ opacity: v.active ? 1 : 0.55 }}>
                {v.values.map((x, j) => <td key={j}><b>{x}</b></td>)}
                <td className="muted"><input type="hidden" name="v_id" value={v.id} />{v.sku}</td>
                <td><input name="v_ean" value={eans[i]} onChange={(e) => setEans((a) => a.map((x, j) => (j === i ? e.target.value.trim() : x)))} aria-label={`Code-barres ${v.values.join(" ")}`} aria-invalid={/^\d{13}$/.test(eans[i]) && !eanValide(eans[i], "EAN 13")} /></td>
                <td><input name="v_autres" defaultValue={v.autres} aria-label={`Autres codes ${v.values.join(" ")}`} /></td>
                <td className="num"><input name="v_prix" inputMode="decimal" defaultValue={v.prix} placeholder={parentPrice} className="qty-in" aria-label={`Prix ${v.values.join(" ")}`} /></td>
                {stockModule && <td className="num"><a href={`/app/stock/article?id=${v.id}`}>{v.stock ?? "—"}</a></td>}
                <td><input type="checkbox" name="v_actif" value={v.id} defaultChecked={v.active} aria-label={`Actif ${v.values.join(" ")}`} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint">Le stock se modifie par les réceptions, mouvements et inventaires de chaque déclinaison (clic sur le stock).</p>
    </>
  );
}

function Soon({ children }: { children: React.ReactNode }) {
  return <p className="af-soon"><span className="soon-badge">à venir</span>{children}</p>;
}

/** Fiche article : onglets Général, Tarification, Caractéristiques, Informations (tous les champs sont envoyés). */
export function ArticleForm({
  a, metier, listes, categories, productTypes, vatRates, defaultVat, suppliers, others, customFields, stockModule,
  autoCode, nextCode = "", refRequired, costRequired, nextEan, stats, action, canCreate = true, dims, grilles, variants = [], initialTab = "general",
}: {
  a: ArticleData | null;
  metier: string;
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
  variants?: Variante[];
  initialTab?: string;
}) {
  const p = a?.profile ?? {};
  const [formErr, setFormErr] = useState("");
  const [tab, setTab] = useState<"general" | "tarif" | "carac" | "decl" | "infos">(
    (["general", "tarif", "carac", "decl", "infos"] as const).find((t) => t === (initialTab === "declinaisons" ? "decl" : initialTab)) ?? "general",
  );
  const axesInit: AxeSel[] = (() => { try { const x = JSON.parse(String(p.declinaisons ?? "[]")); return Array.isArray(x) ? x : []; } catch { return []; } })();
  // Classement et fournisseur : valeurs suivies pour pouvoir choisir une valeur créée à la volée.
  const [opts, setOpts] = useState({ rayons: listes.rayons, familles: listes.familles, marques: listes.marques, collections: listes.collections });
  const [cls, setCls] = useState({
    rayon: str(p, "rayon"), famille: str(p, "famille"), marque: str(p, "marque") || String(a?.attributes.marque ?? ""), collection: str(p, "collection"),
  });
  const [fourn, setFourn] = useState(str(p, "fournisseur"));
  const [fournList, setFournList] = useState(suppliers);
  const [quick, setQuick] = useState<Quick | null>(null);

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
          <input id="a-sku" name="sku" defaultValue={a?.sku ?? ""} required={refRequired && !autoCode} readOnly={autoCode && !!(a?.sku || !a)} placeholder={autoCode ? `Automatique : ${nextCode}` : "Saisi à la main, unique"} title={autoCode ? "Code automatique (Paramètres société > Articles)" : undefined} />
        </div>
        <div className="af-names">
          <div className="field"><label htmlFor="a-name">Libellé</label><input id="a-name" name="name" required defaultValue={a?.name ?? ""} placeholder="Nom affiché en caisse et sur le ticket" /></div>
          <div className="field"><label htmlFor="a-libelle2" className="sr-only">Libellé (suite)</label><input id="a-libelle2" name="libelle2" defaultValue={str(p, "libelle2")} placeholder="Libellé (suite, facultatif)" /></div>
        </div>
      </div>

      <div className="tabs" style={{ marginBottom: "1rem" }} role="tablist">
        {([["general", "Général"], ["tarif", "Tarification"], ["carac", "Caractéristiques"], ...(variants.length ? [["decl", `Déclinaisons (${variants.length})`] as const] : []), ["infos", "Informations"]] as const).map(([k, l]) => (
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

        {dims.actif ? (
          <fieldset className="af-dims">
            <legend>{metier === "restauration" ? "Options (déclinaisons)" : metier === "services" ? "Durées (déclinaisons)" : "Dimensions et déclinaisons"}</legend>
            {grilles.length ? (
              <Declinaisons dims={dims} grilles={grilles} initial={axesInit} hasVariants={variants.length > 0} />
            ) : (
              <p className="muted">Aucune grille pour l&apos;instant.</p>
            )}
            <p className="hint"><a href="/app/parametres/societe/dimensions" target="_top">Gérer les dimensions et les grilles →</a></p>
            {metier === "services" && (
              <div className="cf-grid"><div className="field"><label htmlFor="a-duree">Durée de la prestation (minutes)</label><input id="a-duree" name="duree" inputMode="numeric" defaultValue={String(a?.attributes.duree ?? str(p, "duree"))} /></div></div>
            )}
          </fieldset>
        ) : (
        <fieldset className="af-dims">
          <legend>{metier === "restauration" ? "Options et variantes" : metier === "services" ? "Durée" : "Dimensions"}</legend>
          {metier === "restauration" ? (
            <div className="cf-grid">
              <T p={p} n="variantes" l="Variantes proposées (séparées par des virgules)" wide ph="Ex. Saignant, À point, Bien cuit" />
              <p className="hint" style={{ gridColumn: "1 / -1" }}>Pour choisir l&apos;option à la vente, active les dimensions : <a href="/app/parametres/societe/dimensions" target="_top">Dimensions et grilles →</a></p>
            </div>
          ) : metier === "services" ? (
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

        <div className="field"><label htmlFor="a-comment">Commentaire</label><textarea id="a-comment" name="commentaire" rows={2} defaultValue={str(p, "commentaire")} /></div>

        <div className="cf-cols">
          <div>
            <fieldset>
              <legend>Classement</legend>
              <div className="cf-grid">
                {([["rayon", "rayons", "Rayon"], ["famille", "familles", "Famille"], ["marque", "marques", "Marque"], ["collection", "collections", "Collection"]] as const).map(([n, key, l]) => (
                  <LS key={n} n={n} l={l} opts={opts[key]} value={cls[n]} canAdd={canCreate}
                    onChange={(v) => setCls((c) => ({ ...c, [n]: v }))}
                    onAdd={() => setQuick({ kind: "liste", key, field: n, label: l })} />
                ))}
              </div>
              <p className="hint">Le bouton + crée une valeur sans quitter la fiche. Listes complètes : Paramètres &gt; Administration &gt; Listes de choix (articles).</p>
            </fieldset>
            <fieldset style={{ marginTop: "1rem" }}>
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
          </div>

          <div>
            <fieldset>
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
            <fieldset style={{ marginTop: "1rem" }}>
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
                    {canCreate && <button type="button" className="af-plus" onClick={() => setQuick({ kind: "fournisseur" })} aria-label="Créer un fournisseur" title="Créer un fournisseur"><Plus size={18} /></button>}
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
              <p className="hint">Le code à barres se scanne dans la recherche de l&apos;écran de vente. Impression des étiquettes : à venir.</p>
            </fieldset>
          </div>
        </div>
        <div className="field" style={{ marginTop: "1rem" }}><label htmlFor="a-mots">Mots-clés</label><input id="a-mots" name="motsCles" defaultValue={str(p, "motsCles")} placeholder="Mots utilisés par la recherche (séparés par des espaces)" /></div>
      </div>

      {/* ---------------- Tarification ---------------- */}
      <div hidden={tab !== "tarif"} data-tab="tarif">
        <div className="cf-cols">
          <div>
            <fieldset>
              <legend>Prix de vente</legend>
              <div className="cf-grid">
                <div className="field"><label htmlFor="a-ttc">Prix de vente TTC (€)</label><input id="a-ttc" name="price" required inputMode="decimal" value={ttc} onChange={(e) => onTtc(e.target.value)} /></div>
                <div className="field"><label htmlFor="a-ht">Prix de vente HT (€)</label><input id="a-ht" inputMode="decimal" value={ht} onChange={(e) => onHt(e.target.value)} /></div>
                <div className="field">
                  <label htmlFor="a-vat">TVA</label>
                  <select id="a-vat" name="vatRate" value={vat} onChange={(e) => onVat(Number(e.target.value))}>{vatRates.map((r) => <option key={r.rate} value={r.rate}>{r.label}</option>)}</select>
                </div>
                <div className="field"><label htmlFor="a-remmax">Remise maximale (%)</label><input id="a-remmax" name="remiseMax" inputMode="decimal" defaultValue={str(p, "remiseMax")} placeholder="Sans limite" /></div>
                <S p={p} n="unite" l="Unité de facturation" opts={listes.unites} v={str(p, "unite") || listes.unites[0] || ""} />
                <div className="field"><label htmlFor="a-qref">Prix indiqué pour une quantité de</label><input id="a-qref" name="qteRef" inputMode="decimal" defaultValue={str(p, "qteRef") || "1"} /></div>
                <S p={p} n="categorieTarif" l="Catégorie de tarif" opts={listes.tarifs} />
                <div className="field"><label>Devise</label><input value="Euro (€)" disabled /><small className="soon-txt">Multi-devises à venir</small></div>
              </div>
            </fieldset>

            <fieldset style={{ marginTop: "1rem" }}>
              <legend>Calcul du prix de vente</legend>
              <div className="cf-grid">
                <div className="field">
                  <label htmlFor="a-coefbase">Calculé à partir du</label>
                  <select id="a-coefbase" name="coefBase" value={coefBase} onChange={(e) => setCoefBase(e.target.value)}><option value="achat">Prix d&apos;achat HT</option><option value="revient">Prix de revient HT</option></select>
                </div>
                <div className="field"><label htmlFor="a-coef">Coefficient</label><input id="a-coef" name="coef" inputMode="decimal" value={coef} onChange={(e) => setCoef(e.target.value)} placeholder="Ex. 2,2" /></div>
                <div className="field">
                  <label htmlFor="a-arr">Arrondi du prix TTC</label>
                  <select id="a-arr" name="arrondi" value={arrondi} onChange={(e) => setArrondi(e.target.value)}>{ARRONDIS.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}</select>
                </div>
                <div className="field af-calc"><button type="button" className="btn" onClick={calcule} disabled={!baseCoef || !Number(coef.replace(",", "."))}>Calculer le prix de vente</button></div>
              </div>
              <label className="chk"><input type="checkbox" name="recalcAuto" defaultChecked={p.recalcAuto === true} /><span>Recalcul automatique<small>À chaque réception avec un nouveau prix d&apos;achat, le prix de vente est recalculé avec ce coefficient.</small></span></label>
            </fieldset>
          </div>

          <div>
            <fieldset>
              <legend>Prix d&apos;achat</legend>
              <div className="cf-grid">
                <div className="field"><label htmlFor="a-cost">Prix d&apos;achat HT par défaut (€)</label><input id="a-cost" name="cost" inputMode="decimal" required={costRequired} value={cost} onChange={(e) => setCost(e.target.value)} /></div>
                <div className="field"><label>Dernier prix d&apos;achat HT</label><input value={p.dernierAchatCents != null ? `${eur(p.dernierAchatCents as number)} €` : "—"} disabled /></div>
                <div className="field"><label>Prix moyen pondéré (PMP)</label><input value={pmp != null ? `${eur(pmp)} €` : "—"} disabled /><small className="muted">Calculé à chaque réception</small></div>
              </div>
            </fieldset>
            <fieldset style={{ marginTop: "1rem" }}>
              <legend>Prix de revient</legend>
              <div className="cf-grid">
                <div className="field"><label htmlFor="a-rev">Prix de revient de base HT (€)</label><input id="a-rev" name="revient" inputMode="decimal" value={revient} onChange={(e) => setRevient(e.target.value)} placeholder="Achat + frais (transport…)" /></div>
                <div className="field"><label>Dernier prix de revient</label><input value={p.dernierAchatCents != null ? `${eur(p.dernierAchatCents as number)} €` : "—"} disabled /></div>
              </div>
            </fieldset>
            <fieldset style={{ marginTop: "1rem" }} className={sousMin ? "af-alert" : ""}>
              <legend>Contrôle de la marge</legend>
              <div className="cf-grid">
                <div className="field">
                  <label htmlFor="a-msur">Marge calculée sur</label>
                  <select id="a-msur" name="margeSur" value={margeSur} onChange={(e) => setMargeSur(e.target.value)}>
                    <option value="achat">Prix d&apos;achat par défaut</option>
                    <option value="pmp">Prix moyen pondéré</option>
                    <option value="revient">Prix de revient</option>
                  </select>
                </div>
                <div className="field"><label htmlFor="a-mmin">Marge minimale (taux de marque %)</label><input id="a-mmin" name="margeMin" inputMode="decimal" value={margeMin} onChange={(e) => setMargeMin(e.target.value)} /></div>
              </div>
              <div className="af-marge">
                <div><small>Marge HT</small><b>{m.marge == null ? "—" : `${eur(m.marge)} €`}</b></div>
                <div><small>Taux de marque</small><b>{pct(m.taux)}</b></div>
                <div><small>Coefficient</small><b>{m.coef == null ? "—" : m.coef.toFixed(2).replace(".", ",")}</b></div>
              </div>
              {sousMin && <p className="err-txt" role="alert">⚠ Marge inférieure au minimum fixé ({margeMin} %).</p>}
            </fieldset>
          </div>
        </div>
      </div>

      {/* ---------------- Caractéristiques ---------------- */}
      <div hidden={tab !== "carac"} data-tab="carac">
        <div className="cf-cols">
          <fieldset>
            <legend>Caractéristiques</legend>
            <div className="cf-grid">
              {tenuStock && stockModule && variants.length > 0 && (
                <p className="hint" style={{ gridColumn: "1 / -1" }}>Stock suivi par déclinaison : voir l&apos;onglet Déclinaisons.</p>
              )}
              {tenuStock && stockModule && !variants.length && !axesInit.length && (
                <div className="field"><label htmlFor="a-stock">Stock actuel</label><input id="a-stock" name="stock" inputMode="decimal" defaultValue={a?.stock ?? 0} /><small className="muted">Une modification crée un mouvement « ajustement »</small></div>
              )}
              <T p={p} n="poids" l="Poids net (kg)" />
              <T p={p} n="contenance" l="Contenance / volume" ph="Ex. 75 cl" />
              <T p={p} n="conditionnement" l="Conditionnement (quantité par colis)" />
              <T p={p} n="origine" l="Pays d'origine" />
              {metier === "detail" && <T p={p} n="garantie" l="Garantie (mois)" />}
              <T p={p} n="refFournisseur" l="Référence chez le fournisseur" />
              <T p={p} n="seuilAlerte" l="Seuil d'alerte de stock propre à l'article" ph="Celui de la société si vide" />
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

      {/* ---------------- Déclinaisons ---------------- */}
      {variants.length > 0 && (
        <div hidden={tab !== "decl"} data-tab="decl">
          <TableDeclinaisons variants={variants} noms={dims.noms.filter((_, i) => axesInit.some((x) => x.dim === i + 1))} nbAxes={Math.max(...variants.map((v) => v.values.length))} parentPrice={eur(a?.priceCents)} nextEan={nextEan} stockModule={stockModule} />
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

      {formErr && <p className="err-box" role="alert">⚠ {formErr}</p>}
      <div className="row" style={{ marginTop: "1rem" }}><button className="btn btn-primary">Enregistrer</button></div>
      {quick && (
        <QuickAdd
          q={quick}
          onClose={() => setQuick(null)}
          onCreated={(v) => {
            if (quick.kind === "liste") {
              const { key, field } = quick;
              setOpts((o) => ({ ...o, [key]: o[key].includes(v) ? o[key] : [...o[key], v] }));
              setCls((c) => ({ ...c, [field]: v }));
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
