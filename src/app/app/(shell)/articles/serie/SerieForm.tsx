"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ARRONDIS, CASES, flag } from "@/lib/articles";
import { euros } from "@/lib/money";
import { appliquer, CASES_SERIE, CHAMPS_TEXTE, rienAChanger, type Changements, type ChampTexte, type ModePrix, type SerieRow } from "@/lib/serie";
import { modifierEnSerie } from "./actions";

type Valeurs = Record<"rayons" | "familles" | "marques" | "collections" | "saisons" | "fournisseurs" | "famillesCompta", string[]>;
const pct = (v: number) => `${(v / 100).toLocaleString("fr-FR")} %`;
const COURTS: Record<string, string> = { suspendu: "Vente suspendue", remisablePied: "Remisable en pied", fidelite: "Fidélité", exclureReassort: "Hors réassort" };
const labelCase = (k: string) => COURTS[k] ?? CASES.find((c) => c.key === k)?.label ?? k;
const num = (s: string) => Number(s.replace(",", ".").replace(/\s/g, ""));

export function SerieForm({ rows, categories, valeurs, vatRates }: { rows: SerieRow[]; categories: { id: string; name: string }[]; valeurs: Valeurs; vatRates: number[] }) {
  const router = useRouter();
  const catName = (id: string) => categories.find((c) => c.id === id)?.name ?? "—";

  // ---- 1. Sélection ----
  const [q, setQ] = useState("");
  const [f, setF] = useState<Record<string, string>>({});
  const [etat, setEtat] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const visibles = useMemo(() => {
    const t = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (t && !`${r.sku} ${r.name} ${r.p.codeBarre ?? ""}`.toLowerCase().includes(t)) return false;
      if (f.categoryId && r.categoryId !== f.categoryId) return false;
      for (const c of CHAMPS_TEXTE) if (f[c.key] && (r.p[c.key] ?? "") !== f[c.key]) return false;
      if (f.vat && String(r.vatRate) !== f.vat) return false;
      if (etat === "actifs" && !r.active) return false;
      if (etat === "inactifs" && r.active) return false;
      return true;
    });
  }, [rows, q, f, etat]);
  const tousCoches = visibles.length > 0 && visibles.every((r) => sel.has(r.id));
  const basculerTous = () => {
    const n = new Set(sel);
    if (tousCoches) visibles.forEach((r) => n.delete(r.id));
    else visibles.forEach((r) => n.add(r.id));
    setSel(n);
  };
  const basculer = (id: string) => {
    const n = new Set(sel);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    setSel(n);
  };
  const setFiltre = (k: string) => (e: React.ChangeEvent<HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  // ---- 2. Modifications (une case par champ : seul ce qui est coché est changé) ----
  const [on, setOn] = useState<Record<string, boolean>>({});
  const [v, setV] = useState<Record<string, string>>({ prixMode: "pct", paMode: "pct", arrondi: "", active: "1" });
  const tog = (k: string) => setOn({ ...on, [k]: !on[k] });
  const val = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value });

  const changements: Changements = useMemo(() => {
    const c: Changements = {};
    if (on.categoryId) c.categoryId = v.categoryId ?? "";
    for (const t of CHAMPS_TEXTE) if (on[t.key]) (c.textes ??= {})[t.key as ChampTexte] = v[t.key] ?? "";
    if (on.vat && v.vat) c.vatRate = Number(v.vat);
    if (on.prix && v.prix && Number.isFinite(num(v.prix))) c.prix = { mode: (v.prixMode as ModePrix) || "pct", valeur: num(v.prix), arrondi: v.arrondi ?? "" };
    if (on.pa && v.pa && Number.isFinite(num(v.pa))) c.pa = { mode: v.paMode === "fixe" ? "fixe" : "pct", valeur: num(v.pa) };
    for (const k of CASES_SERIE) if (on[`case_${k}`]) (c.cases ??= {})[k] = (v[`case_${k}`] ?? "1") === "1";
    if (on.active) c.active = v.active !== "0";
    return c;
  }, [on, v]);

  // ---- 3. Aperçu ----
  const choisis = rows.filter((r) => sel.has(r.id));
  const apercu = choisis.map((r) => {
    const a = appliquer(r, changements);
    const diffs: [string, string, string][] = [];
    if (a.categoryId !== r.categoryId) diffs.push(["Catégorie", catName(r.categoryId), catName(a.categoryId)]);
    for (const t of CHAMPS_TEXTE) if ((a.p[t.key] ?? "") !== (r.p[t.key] ?? "")) diffs.push([t.label, String(r.p[t.key] || "—"), String(a.p[t.key] || "—")]);
    if (a.vatRate !== r.vatRate) diffs.push(["TVA", pct(r.vatRate), pct(a.vatRate)]);
    if (a.costCents !== r.costCents) diffs.push(["Prix d'achat HT", r.costCents == null ? "—" : euros(r.costCents), a.costCents == null ? "—" : euros(a.costCents)]);
    if (a.priceCents !== r.priceCents) diffs.push(["Prix de vente TTC", euros(r.priceCents), euros(a.priceCents)]);
    for (const k of CASES_SERIE) if (flag(a.p, k) !== flag(r.p, k)) diffs.push([labelCase(k), flag(r.p, k) ? "Oui" : "Non", flag(a.p, k) ? "Oui" : "Non"]);
    if (a.active !== r.active) diffs.push(["Actif", r.active ? "Oui" : "Non", a.active ? "Oui" : "Non"]);
    return { r, diffs };
  });
  const touches = apercu.filter((x) => x.diffs.length > 0);
  const sansPa = changements.prix?.mode === "coef" ? choisis.filter((r) => appliquer(r, { pa: changements.pa }).costCents == null).length : 0;

  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok?: string; erreur?: string } | null>(null);
  const [confirmer, setConfirmer] = useState(false);
  const lancer = () => {
    setMsg(null);
    start(async () => {
      const res = await modifierEnSerie(touches.map((x) => x.r.id), changements);
      setMsg(res);
      setConfirmer(false);
      if (res?.ok) {
        setOn({});
        router.refresh();
      }
    });
  };

  const champ = (k: string, label: string, control: React.ReactNode) => (
    <div className={`se-champ${on[k] ? " on" : ""}`} key={k}>
      <label className="chk se-chk">
        <input type="checkbox" checked={!!on[k]} onChange={() => tog(k)} aria-label={`Modifier : ${label}`} />
        <span>{label}</span>
      </label>
      <div className="se-ctl">{on[k] ? control : <span className="muted">Inchangé</span>}</div>
    </div>
  );
  const ouiNon = (k: string) => (
    <select value={v[k] ?? "1"} onChange={val(k)} aria-label="Nouvelle valeur">
      <option value="1">Oui</option>
      <option value="0">Non</option>
    </select>
  );

  return (
    <div className="se-page">
      <section className="card">
        <h2 className="se-h">1. Articles à modifier <span className="badge">{sel.size} sélectionné{sel.size > 1 ? "s" : ""}</span></h2>
        <div className="se-filtres">
          <input type="search" placeholder="Code, libellé ou code-barres" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher" />
          <select value={f.categoryId ?? ""} onChange={setFiltre("categoryId")} aria-label="Catégorie">
            <option value="">Toutes catégories</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {CHAMPS_TEXTE.map((c) => valeurs[c.liste].length > 0 && (
            <select key={c.key} value={f[c.key] ?? ""} onChange={setFiltre(c.key)} aria-label={c.label}>
              <option value="">{c.label} : tous</option>
              {valeurs[c.liste].map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          ))}
          <select value={f.vat ?? ""} onChange={setFiltre("vat")} aria-label="TVA">
            <option value="">TVA : toutes</option>
            {vatRates.map((t) => <option key={t} value={t}>{pct(t)}</option>)}
          </select>
          <select value={etat} onChange={(e) => setEtat(e.target.value)} aria-label="État">
            <option value="">Actifs et inactifs</option>
            <option value="actifs">Actifs</option>
            <option value="inactifs">Inactifs</option>
          </select>
        </div>
        <div className="se-actions">
          <button type="button" className="btn" onClick={basculerTous} disabled={!visibles.length}>
            {tousCoches ? "Décocher" : "Cocher"} les {visibles.length} article{visibles.length > 1 ? "s" : ""} affiché{visibles.length > 1 ? "s" : ""}
          </button>
          {sel.size > 0 && <button type="button" className="btn" onClick={() => setSel(new Set())}>Vider la sélection</button>}
        </div>
        <div className="se-scroll">
          <table className="list se-table">
            <thead>
              <tr>
                <th><input type="checkbox" checked={tousCoches} onChange={basculerTous} aria-label="Tout cocher" /></th>
                <th>Code</th><th>Libellé</th><th>Catégorie</th><th>Rayon</th><th>Famille</th><th>Marque</th><th>Fournisseur</th><th className="num">TVA</th><th className="num">PA HT</th><th className="num">PV TTC</th><th>État</th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((r) => (
                <tr key={r.id} className={sel.has(r.id) ? "se-sel" : ""} onClick={() => basculer(r.id)}>
                  <td><input type="checkbox" checked={sel.has(r.id)} onChange={() => basculer(r.id)} onClick={(e) => e.stopPropagation()} aria-label={`Choisir ${r.name}`} /></td>
                  <td>{r.sku}</td>
                  <td>{r.name}{r.kids > 0 && <small className="muted"> ({r.kids} dim.)</small>}</td>
                  <td>{r.categoryId ? catName(r.categoryId) : "—"}</td>
                  <td>{String(r.p.rayon || "")}</td><td>{String(r.p.famille || "")}</td><td>{String(r.p.marque || "")}</td><td>{String(r.p.fournisseur || "")}</td>
                  <td className="num">{pct(r.vatRate)}</td>
                  <td className="num">{r.costCents == null ? "—" : euros(r.costCents)}</td>
                  <td className="num">{euros(r.priceCents)}</td>
                  <td>{!r.active ? "Inactif" : r.p.suspendu === true ? "Suspendu" : "Actif"}</td>
                </tr>
              ))}
              {!visibles.length && <tr><td colSpan={12} className="muted">Aucun article ne correspond aux filtres.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <h2 className="se-h">2. Modifications</h2>
        <p className="muted se-intro">Coche les champs à changer. Les autres restent tels quels.</p>
        <div className="se-grid">
          <div>
            <h3 className="se-sub">Classement</h3>
            {champ("categoryId", "Catégorie", (
              <select value={v.categoryId ?? ""} onChange={val("categoryId")} aria-label="Nouvelle catégorie">
                <option value="">Sans catégorie</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            ))}
            {CHAMPS_TEXTE.map((t) => champ(t.key, t.label, (
              <>
                <input list={`se-l-${t.key}`} value={v[t.key] ?? ""} onChange={val(t.key)} placeholder="Vide = effacer" aria-label={`Nouvelle valeur : ${t.label}`} />
                <datalist id={`se-l-${t.key}`}>{valeurs[t.liste].map((x) => <option key={x} value={x} />)}</datalist>
              </>
            )))}
          </div>
          <div>
            <h3 className="se-sub">Prix et TVA</h3>
            {champ("vat", "Taux de TVA", (
              <select value={v.vat ?? ""} onChange={val("vat")} aria-label="Nouveau taux de TVA">
                <option value="">Choisir…</option>
                {vatRates.map((t) => <option key={t} value={t}>{pct(t)}</option>)}
              </select>
            ))}
            {champ("pa", "Prix d'achat HT", (
              <div className="se-inline">
                <select value={v.paMode} onChange={val("paMode")} aria-label="Mode prix d'achat">
                  <option value="pct">Variation en %</option>
                  <option value="fixe">Nouveau prix (€)</option>
                </select>
                <input inputMode="decimal" value={v.pa ?? ""} onChange={val("pa")} placeholder={v.paMode === "fixe" ? "ex. 12,50" : "ex. 5 ou -10"} aria-label="Valeur prix d'achat" />
              </div>
            ))}
            {champ("prix", "Prix de vente TTC", (
              <div className="se-inline">
                <select value={v.prixMode} onChange={val("prixMode")} aria-label="Mode prix de vente">
                  <option value="pct">Variation en %</option>
                  <option value="montant">Variation en €</option>
                  <option value="fixe">Nouveau prix (€)</option>
                  <option value="coef">Coefficient sur prix d&apos;achat</option>
                </select>
                <input inputMode="decimal" value={v.prix ?? ""} onChange={val("prix")} placeholder={v.prixMode === "coef" ? "ex. 2,2" : v.prixMode === "fixe" ? "ex. 19,90" : "ex. 5 ou -10"} aria-label="Valeur prix de vente" />
                <select value={v.arrondi} onChange={val("arrondi")} aria-label="Arrondi">
                  {ARRONDIS.map((a) => <option key={a.key} value={a.key}>Arrondi : {a.label.toLowerCase()}</option>)}
                </select>
              </div>
            ))}
            <p className="hint">Si seule la TVA change, le prix TTC est conservé. Les articles dimensionnés qui ont un prix propre gardent leur prix.</p>
          </div>
          <div>
            <h3 className="se-sub">Options et état</h3>
            {CASES_SERIE.map((k) => champ(`case_${k}`, labelCase(k), ouiNon(`case_${k}`)))}
            {champ("active", "Article actif", (
              <select value={v.active} onChange={val("active")} aria-label="Actif">
                <option value="1">Oui (réactiver)</option>
                <option value="0">Non (désactiver)</option>
              </select>
            ))}
          </div>
        </div>
      </section>

      <section className="card">
        <h2 className="se-h">3. Aperçu avant validation</h2>
        {!sel.size ? (
          <p className="muted">Coche des articles à l&apos;étape 1.</p>
        ) : rienAChanger(changements) ? (
          <p className="muted">Coche au moins un champ à l&apos;étape 2.</p>
        ) : (
          <>
            <p>
              <b>{touches.length}</b> article{touches.length > 1 ? "s" : ""} sur {sel.size} seront modifiés
              {touches.reduce((n, x) => n + x.r.kids, 0) > 0 && <> (et leurs {touches.reduce((n, x) => n + x.r.kids, 0)} articles dimensionnés)</>}.
              {sel.size - touches.length > 0 && <span className="muted"> {sel.size - touches.length} déjà à jour.</span>}
            </p>
            {sansPa > 0 && <p className="err-txt">{sansPa} article{sansPa > 1 ? "s" : ""} sans prix d&apos;achat : leur prix de vente ne change pas.</p>}
            <div className="se-scroll">
              <table className="list se-table">
                <thead><tr><th>Code</th><th>Libellé</th><th>Changements (avant → après)</th></tr></thead>
                <tbody>
                  {touches.slice(0, 300).map(({ r, diffs }) => (
                    <tr key={r.id}>
                      <td>{r.sku}</td><td>{r.name}</td>
                      <td>{diffs.map(([ch, av, ap]) => <span key={ch} className="se-diff"><b>{ch} :</b> <span className="se-avant">{av}</span> → <span className="se-apres">{ap}</span></span>)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {touches.length > 300 && <p className="muted">Aperçu limité aux 300 premiers articles.</p>}
          </>
        )}
        {msg?.ok && <p className="ok" role="status">{msg.ok}</p>}
        {msg?.erreur && <p className="error" role="alert">{msg.erreur}</p>}
        <div className="se-actions se-valider">
          {!confirmer ? (
            <button type="button" className="btn btn-primary" disabled={!touches.length || pending} onClick={() => setConfirmer(true)}>
              Appliquer aux {touches.length} article{touches.length > 1 ? "s" : ""}
            </button>
          ) : (
            <>
              <span>Confirmer la modification de {touches.length} article{touches.length > 1 ? "s" : ""} ?</span>
              <button type="button" className="btn btn-primary" disabled={pending} onClick={lancer}>{pending ? "Enregistrement…" : "Confirmer"}</button>
              <button type="button" className="btn" disabled={pending} onClick={() => setConfirmer(false)}>Annuler</button>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
