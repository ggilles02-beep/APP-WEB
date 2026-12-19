"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { euros } from "@/lib/money";
import { desactiverEnSerie, supprimerEnSerie } from "./actions";

export type SuppRow = {
  id: string; sku: string; name: string; categorie: string; famille: string; marque: string;
  priceCents: number; active: boolean; kids: number; mouv: string[];
};

const s = (n: number) => (n > 1 ? "s" : "");

export function SuppressionForm({ rows, categories }: { rows: SuppRow[]; categories: string[] }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [vue, setVue] = useState("libres");
  const [etat, setEtat] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const visibles = useMemo(() => {
    const t = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (t && !`${r.sku} ${r.name}`.toLowerCase().includes(t)) return false;
      if (cat && r.categorie !== cat) return false;
      if (vue === "libres" && r.mouv.length) return false;
      if (vue === "mouv" && !r.mouv.length) return false;
      if (etat === "actifs" && !r.active) return false;
      if (etat === "inactifs" && r.active) return false;
      return true;
    });
  }, [rows, q, cat, vue, etat]);
  const tous = visibles.length > 0 && visibles.every((r) => sel.has(r.id));
  const basculerTous = () => {
    const n = new Set(sel);
    visibles.forEach((r) => (tous ? n.delete(r.id) : n.add(r.id)));
    setSel(n);
  };
  const basculer = (id: string) => {
    const n = new Set(sel);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    setSel(n);
  };

  const choisis = rows.filter((r) => sel.has(r.id));
  const libres = choisis.filter((r) => !r.mouv.length);
  const bloques = choisis.filter((r) => r.mouv.length);
  const bloquesActifs = bloques.filter((r) => r.active);
  const nKids = libres.reduce((n, r) => n + r.kids, 0);

  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok?: string; erreur?: string } | null>(null);
  const [confirmer, setConfirmer] = useState<"" | "supp" | "desac">("");
  const lancer = (quoi: "supp" | "desac") => {
    setMsg(null);
    start(async () => {
      const res = quoi === "supp" ? await supprimerEnSerie(libres.map((r) => r.id)) : await desactiverEnSerie(bloquesActifs.map((r) => r.id));
      setMsg(res);
      setConfirmer("");
      if (res?.ok) {
        const n = new Set(sel);
        (quoi === "supp" ? libres : bloquesActifs).forEach((r) => n.delete(r.id));
        setSel(n);
        router.refresh();
      }
    });
  };

  return (
    <div className="se-page">
      <section className="card">
        <h2 className="se-h">1. Articles à supprimer <span className="badge">{sel.size} sélectionné{s(sel.size)}</span></h2>
        <div className="se-filtres">
          <input type="search" placeholder="Code ou libellé" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher" />
          <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Catégorie">
            <option value="">Toutes catégories</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={vue} onChange={(e) => setVue(e.target.value)} aria-label="Mouvements">
            <option value="libres">Non mouvementés</option>
            <option value="mouv">Mouvementés</option>
            <option value="">Tous les articles</option>
          </select>
          <select value={etat} onChange={(e) => setEtat(e.target.value)} aria-label="État">
            <option value="">Actifs et inactifs</option>
            <option value="actifs">Actifs</option>
            <option value="inactifs">Inactifs</option>
          </select>
        </div>
        <div className="se-actions">
          <button type="button" className="btn" onClick={basculerTous} disabled={!visibles.length}>
            {tous ? "Décocher" : "Cocher"} les {visibles.length} article{s(visibles.length)} affiché{s(visibles.length)}
          </button>
          {sel.size > 0 && <button type="button" className="btn" onClick={() => setSel(new Set())}>Vider la sélection</button>}
        </div>
        <div className="se-scroll">
          <table className="list se-table">
            <thead>
              <tr>
                <th><input type="checkbox" checked={tous} onChange={basculerTous} aria-label="Tout cocher" /></th>
                <th>Code</th><th>Libellé</th><th>Catégorie</th><th>Famille</th><th>Marque</th><th className="num">PV TTC</th><th>État</th><th>Mouvements</th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((r) => (
                <tr key={r.id} className={sel.has(r.id) ? "se-sel" : ""} onClick={() => basculer(r.id)}>
                  <td><input type="checkbox" checked={sel.has(r.id)} onChange={() => basculer(r.id)} onClick={(e) => e.stopPropagation()} aria-label={`Choisir ${r.name}`} /></td>
                  <td>{r.sku}</td>
                  <td>{r.name}{r.kids > 0 && <small className="muted"> ({r.kids} dim.)</small>}</td>
                  <td>{r.categorie || "—"}</td><td>{r.famille}</td><td>{r.marque}</td>
                  <td className="num">{euros(r.priceCents)}</td>
                  <td>{r.active ? "Actif" : "Inactif"}</td>
                  <td>{r.mouv.length ? <span className="sup-mouv">{r.mouv.join(", ")}</span> : <span className="sup-libre">Aucun</span>}</td>
                </tr>
              ))}
              {!visibles.length && <tr><td colSpan={9} className="muted">Aucun article ne correspond aux filtres.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <h2 className="se-h">2. Aperçu avant validation</h2>
        {!sel.size ? (
          <p className="muted">Coche des articles à l&apos;étape 1.</p>
        ) : (
          <>
            <p>
              <b>{libres.length}</b> article{s(libres.length)} non mouvementé{s(libres.length)} {libres.length > 1 ? "seront supprimés" : "sera supprimé"}
              {nKids > 0 && <> avec {nKids} article{s(nKids)} dimensionné{s(nKids)}</>}. Cette suppression est définitive.
            </p>
            {libres.length > 0 && (
              <p className="sup-liste">{libres.slice(0, 60).map((r) => `${r.sku ? r.sku + " " : ""}${r.name}`).join(" · ")}{libres.length > 60 ? " …" : ""}</p>
            )}
            {bloques.length > 0 && (
              <div className="sup-bloques">
                <p>
                  <b>{bloques.length}</b> article{s(bloques.length)} mouvementé{s(bloques.length)} {bloques.length > 1 ? "sont exclus" : "est exclu"} de la suppression
                  {bloquesActifs.length > 0 ? <> ; tu peux {bloquesActifs.length > 1 ? `désactiver les ${bloquesActifs.length} encore actifs` : "le désactiver"} à la place (historique conservé).</> : <> ; ils sont déjà inactifs.</>}
                </p>
                <p className="sup-liste">{bloques.slice(0, 30).map((r) => `${r.sku ? r.sku + " " : ""}${r.name} (${r.mouv.join(", ")})`).join(" · ")}{bloques.length > 30 ? " …" : ""}</p>
              </div>
            )}
          </>
        )}
        {msg?.ok && <p className="ok" role="status">{msg.ok}</p>}
        {msg?.erreur && <p className="error" role="alert">{msg.erreur}</p>}
        <div className="se-actions se-valider">
          {confirmer === "" && (
            <>
              <button type="button" className="btn btn-danger" disabled={!libres.length || pending} onClick={() => setConfirmer("supp")}>
                Supprimer {libres.length} article{s(libres.length)}
              </button>
              {bloquesActifs.length > 0 && (
                <button type="button" className="btn" disabled={pending} onClick={() => setConfirmer("desac")}>
                  {bloquesActifs.length > 1 ? `Désactiver les ${bloquesActifs.length} mouvementés` : "Désactiver l'article mouvementé"}
                </button>
              )}
            </>
          )}
          {confirmer === "supp" && (
            <>
              <span>Supprimer définitivement {libres.length} article{s(libres.length)}{nKids ? ` et ${nKids} dimensionné${s(nKids)}` : ""} ?</span>
              <button type="button" className="btn btn-danger" disabled={pending} onClick={() => lancer("supp")}>{pending ? "Suppression…" : "Confirmer la suppression"}</button>
              <button type="button" className="btn" disabled={pending} onClick={() => setConfirmer("")}>Annuler</button>
            </>
          )}
          {confirmer === "desac" && (
            <>
              <span>Désactiver {bloquesActifs.length} article{s(bloquesActifs.length)} ?</span>
              <button type="button" className="btn btn-primary" disabled={pending} onClick={() => lancer("desac")}>{pending ? "Enregistrement…" : "Confirmer la désactivation"}</button>
              <button type="button" className="btn" disabled={pending} onClick={() => setConfirmer("")}>Annuler</button>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
