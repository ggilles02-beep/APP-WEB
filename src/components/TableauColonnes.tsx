"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { classeurXlsx, type CelluleX } from "@/lib/xlsx";
import { ProfilsAffichage } from "@/components/ProfilsAffichage";
import { ecrirePreference } from "@/app/app/preferences-actions";

export type ColDef = { cle: string; label: string; groupe: string; num?: boolean; href?: string; dimUtile?: boolean; accent?: boolean; code?: string; nom?: string };
export type Entete = "les-deux" | "code" | "nom";
/** Valeurs brutes (nombres) des cellules pour l'export Excel, sinon le texte affiché. */
export type LigneT = { id: string; href?: string; cells: Record<string, string>; tons?: Record<string, string>; brut?: Record<string, number | string>; liens?: Record<string, { href: string; label: string; titre?: string }> };

/**
 * Tableau dont les colonnes se choisissent par une petite icône en bout d'en-tête (GYL 12 déc.) ; le choix est gardé par utilisateur
 * (préférence « colonnes_tableaux », une entrée par tableau). Réutilisable pour toute liste d'articles ou d'état de stock.
 * La colonne « lienCle » porte le lien vers la fiche.
 */
export function TableauColonnes({ tableId, colonnes, lignes, initial, lienCle, vide, titre, pied, enteteInitial = "les-deux", enfants, gauche }: { gauche?: React.ReactNode; enfants?: Record<string, LigneT[]>; enteteInitial?: Entete; titre?: string; pied?: Record<string, string>; tableId: string; colonnes: ColDef[]; lignes: LigneT[]; initial: string[]; lienCle?: string; vide?: string }) {
  const [vis, setVis] = useState<string[]>(initial);
  const [ouvert, setOuvert] = useState(false);
  const [glisse, setGlisse] = useState<string | null>(null);
  // En-tête des colonnes d'établissement ou de dépôt : code, libellé ou les deux (choix mémorisé par utilisateur et dans les profils).
  const [entete, setEntete] = useState<Entete>(enteteInitial);
  // Largeurs de colonnes ajustées à la souris (mémorisées par utilisateur, « cle=px »), lignes dépliées (articles génériques).
  const [larg, setLarg] = useState<Record<string, number>>({});
  const [ouverts, setOuverts] = useState<Set<string>>(new Set());
  useEffect(() => {
    void fetch("/app/colonnes", { cache: "no-store" }).then((x) => (x.ok ? x.json() : {})).then((m: Record<string, string[]>) => {
      const v = m?.[`entete:${tableId}`]?.[0]; if (v === "code" || v === "nom" || v === "les-deux") setEntete(v);
      const l: Record<string, number> = {};
      for (const e of m?.[`larg:${tableId}`] ?? []) { const [k, w] = e.split("="); if (k && Number(w) > 20) l[k] = Number(w); }
      setLarg(l);
    }).catch(() => {});
  }, [tableId]);
  const memoriserLarg = (l: Record<string, number>) => {
    void (async () => {
      const r = await fetch("/app/colonnes?t=" + encodeURIComponent(tableId), { cache: "no-store" }).then((x) => (x.ok ? x.json() : {})).catch(() => ({}));
      await ecrirePreference("colonnes_tableaux", { ...(r as object), [`larg:${tableId}`]: Object.entries(l).map(([k, w]) => `${k}=${Math.round(w)}`) });
    })();
  };
  /** Poignée au bord droit d'un en-tête : tirer pour ajuster la largeur, double-clic pour revenir à la largeur automatique. */
  const poignee = (cle: string) => (
    <span className="tc-poignee" title="Tirer pour ajuster la largeur (double-clic : automatique)" draggable={false}
      onDragStart={(e) => { e.preventDefault(); e.stopPropagation(); }}
      onDoubleClick={(e) => { e.stopPropagation(); setLarg((l) => { const n = { ...l }; delete n[cle]; memoriserLarg(n); return n; }); }}
      onMouseDown={(e) => {
        e.preventDefault(); e.stopPropagation();
        const th = (e.currentTarget.parentElement as HTMLElement); const x0 = e.clientX; const w0 = th.getBoundingClientRect().width; let dernier = w0;
        const bouge = (ev: MouseEvent) => { dernier = Math.max(40, w0 + ev.clientX - x0); setLarg((l) => ({ ...l, [cle]: dernier })); };
        const fin = () => { document.removeEventListener("mousemove", bouge); document.removeEventListener("mouseup", fin); setLarg((l) => { const n = { ...l, [cle]: dernier }; memoriserLarg(n); return n; }); };
        document.addEventListener("mousemove", bouge); document.addEventListener("mouseup", fin);
      }} onClick={(e) => e.stopPropagation()} />
  );
  const styleLarg = (cle: string): React.CSSProperties | undefined => (larg[cle] ? { width: larg[cle], minWidth: larg[cle], maxWidth: larg[cle], overflow: "hidden", textOverflow: "ellipsis" } : undefined);
  const libelle = (c: ColDef) => (c.code && c.nom ? (entete === "code" ? c.code : entete === "nom" ? c.nom : `${c.code} · ${c.nom}`) : c.label);
  const changerEntete = (e: Entete) => {
    setEntete(e);
    void (async () => {
      const r = await fetch("/app/colonnes?t=" + encodeURIComponent(tableId), { cache: "no-store" }).then((x) => (x.ok ? x.json() : {})).catch(() => ({}));
      await ecrirePreference("colonnes_tableaux", { ...(r as object), [`entete:${tableId}`]: [e] });
    })();
  };
  // Tri par clic sur l'en-tête : croissant, décroissant, puis ordre d'origine. Nombres, montants et dates (jj/mm/aaaa) sont comparés comme tels.
  const [tri, setTri] = useState<{ cle: string; sens: 1 | -1 } | null>(null);
  const clic = (cle: string) => setTri((t) => (t?.cle !== cle ? { cle, sens: 1 } : t.sens === 1 ? { cle, sens: -1 } : null));
  const bascule = (cle: string) => enregistrer(vis.includes(cle) ? vis.filter((c) => c !== cle) : [...vis, cle]);
  /** Glisser-déposer d'un en-tête : la colonne prend la place de celle sur laquelle elle est déposée. */
  const deplacer = (de: string, vers: string) => {
    if (de === vers) return;
    const n = vis.filter((c) => c !== de);
    n.splice(Math.max(0, n.indexOf(vers) + (vis.indexOf(de) < vis.indexOf(vers) ? 1 : 0)), 0, de);
    enregistrer(n);
  };
  const enregistrer = (n: string[]) => {
    setVis(n);
    void (async () => {
      try {
        const r = await fetch("/app/colonnes?t=" + encodeURIComponent(tableId), { cache: "no-store" }).then((x) => (x.ok ? x.json() : {})).catch(() => ({}));
        await ecrirePreference("colonnes_tableaux", { ...(r as object), [tableId]: n, [`v2:${tableId}`]: ["1"] });
      } catch { /* non enregistré */ }
    })();
  };
  /** Excel : colonnes visibles dans l'ordre choisi, nombres typés (valeur brute si fournie), filtres appliqués en 2e feuille. */
  const excel = () => {
    const nombre = (v: string) => { const t = v.replace(/[\s\u202f\u00a0]*€$/, ""); return t !== "" && /^-?[\d\s\u202f\u00a0]+(,\d+)?$/.test(t) ? Number(t.replace(/[\s\u202f\u00a0]/g, "").replace(",", ".")) : v; };
    const euro = (c: ColDef) => lignes.some((l) => /€$/.test(l.cells[c.cle] ?? ""));
    const feuilles = [{
      nom: titre ?? "Stock",
      colonnes: affichees.map((c) => ({ titre: libelle(c), type: c.num ? (euro(c) ? ("euro" as const) : ("decimal" as const)) : ("texte" as const) })),
      lignes: [...triees.map((l) => ({ ...l })), ...(pieds ? [{ id: "pied", cells: pieds } as LigneT] : [])].map((l) => affichees.map((c): CelluleX => (l.brut?.[c.cle] ?? (c.num ? nombre(l.cells[c.cle] ?? "") : l.cells[c.cle]))) ),
    }, {
      nom: "Filtres",
      colonnes: [{ titre: "Filtre" }, { titre: "Valeur" }],
      lignes: [...new URLSearchParams(window.location.search).entries()].map(([k, v]) => [k, v] as CelluleX[]).concat([["Édité le", new Date().toLocaleString("fr-FR")]]),
    }];
    const b = classeurXlsx(feuilles);
    const url = URL.createObjectURL(new Blob([b as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const a = document.createElement("a");
    a.href = url; a.download = `${tableId}-${new Date().toISOString().slice(0, 10)}.xlsx`; a.click();
    URL.revokeObjectURL(url);
  };
  const valeurTri = (v: string): number | string => {
    const d = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(v);
    if (d) return Date.UTC(+d[3], +d[2] - 1, +d[1]);
    const x = v.replace(/[\s\u202f\u00a0+]|€|%|j$/g, "").replace(",", ".");
    return x !== "" && x !== "—" && Number.isFinite(Number(x)) ? Number(x) : v.toLowerCase();
  };
  const triees = tri ? [...lignes].sort((a, b) => {
    const x = valeurTri(a.cells[tri.cle] ?? ""), y = valeurTri(b.cells[tri.cle] ?? "");
    const vide = (v: number | string) => v === "" || v === "—";
    if (vide(x) !== vide(y)) return vide(x) ? 1 : -1;
    return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "fr", { numeric: true })) * tri.sens;
  }) : lignes;
  const affichees = vis.map((k) => colonnes.find((c) => c.cle === k)).filter((c): c is ColDef => Boolean(c));
  /** Totaux de pied (GYL 12 déc.) : somme des colonnes numériques affichées sur toute la sélection ; rien pour les prix, taux et marges (la somme n'a pas de sens) ; « pied » fourni par la page prime. */
  const pieds: Record<string, string> | undefined = (() => {
    if (!lignes.length && !pied) return undefined;
    const r: Record<string, string> = { ...(pied ?? {}) };
    const lire = (v: string) => { const t = v.replace(/[\s\u202f\u00a0]*(€|%)$/, ""); return /^-?[\d\s\u202f\u00a0]+(,\d+)?$/.test(t) && t.trim() !== "" ? Number(t.replace(/[\s\u202f\u00a0]/g, "").replace(",", ".")) : null; };
    let any = false;
    for (const c of affichees) {
      if (!c.num || (r[c.cle] ?? "") !== "" || /taux|%|marge|remise/i.test(c.label)) continue;
      let somme = 0, n = 0, dec = 0, euro = false;
      for (const l of lignes) {
        const b = l.brut?.[c.cle];
        const t = l.cells[c.cle] ?? "";
        const v = typeof b === "number" ? b : lire(t);
        if (v === null || Number.isNaN(v)) continue;
        somme += v; n++;
        const m = /,(\d+)/.exec(t); if (m) dec = Math.max(dec, m[1].length);
        if (/€\s*$/.test(t)) euro = true;
      }
      if (!n) continue;
      any = true;
      r[c.cle] = somme.toLocaleString("fr-FR", { minimumFractionDigits: dec, maximumFractionDigits: Math.max(dec, 0) }) + (euro ? " €" : "");
    }
    if (!any && !pied) return undefined;
    const premiere = affichees.find((c) => !c.num);
    if (!pied && premiere && r[premiere.cle] === undefined) r[premiere.cle] = "Total";
    return r;
  })();
  useEffect(() => {
    if (!ouvert) return;
    const clavier = (e: KeyboardEvent) => { if (e.key === "Escape") setOuvert(false); };
    const clic = (e: MouseEvent) => { const t = e.target as HTMLElement | null; if (t && !t.closest(".tc-pop") && !t.closest(".tc-btn")) setOuvert(false); };
    document.addEventListener("keydown", clavier); document.addEventListener("mousedown", clic);
    return () => { document.removeEventListener("keydown", clavier); document.removeEventListener("mousedown", clic); };
  }, [ouvert]);
  const groupes = [...new Set(colonnes.map((c) => c.groupe))];
  return (
    <>
    <div className="row" style={{ justifyContent: "flex-end", gap: ".4rem", marginBottom: ".3rem", alignItems: "center" }}>
      {gauche && <span style={{ marginRight: "auto", fontWeight: 600, color: "#0e3a5f" }}>{gauche}</span>}
      <ProfilsAffichage tableId={tableId} colonnes={vis} tri={tri} entete={entete} appliquer={(c) => { enregistrer(c.colonnes.filter((k) => colonnes.some((x) => x.cle === k))); setTri(c.tri); if (c.entete) changerEntete(c.entete as Entete); }} />
      <button type="button" className="btn" onClick={excel}>Excel</button>
      <button type="button" className="btn" onClick={() => window.print()}>Imprimer</button>
    </div>
    <table className="list" id={tableId}>
      <thead>
        <tr>
          {affichees.map((c) => <th key={c.cle} className={[c.num ? "num" : "", c.accent ? "tc-accent" : ""].filter(Boolean).join(" ") || undefined} draggable title="Glisser pour déplacer la colonne" style={{ cursor: "grab", opacity: glisse === c.cle ? 0.4 : 1, position: "relative", ...styleLarg(c.cle) }}
            onDragStart={(e) => { setGlisse(c.cle); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", c.cle); }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); const de = e.dataTransfer.getData("text/plain") || glisse; if (de) deplacer(de, c.cle); setGlisse(null); }}
            onDragEnd={() => setGlisse(null)}>{c.href ? <Link href={c.href}>{c.label}</Link> : <span onClick={() => clic(c.cle)} style={{ cursor: "pointer" }}>{libelle(c)}{tri?.cle === c.cle ? (tri.sens === 1 ? " ▲" : " ▼") : ""}</span>}{poignee(c.cle)}</th>)}
          <th style={{ width: 28, position: "relative", textAlign: "right" }}>
            <button type="button" className="tc-btn" title="Colonnes à afficher" aria-label="Colonnes à afficher" onClick={() => setOuvert((o) => !o)}>⊞</button>
            {ouvert && createPortal(
              <div className="tc-pop" role="dialog" aria-label="Colonnes disponibles">
                <button type="button" className="tc-fermer" aria-label="Fermer" title="Fermer (Échap)" onClick={() => setOuvert(false)}>✕</button>
                {colonnes.some((c) => c.code && c.nom) && (
                  <div className="row" style={{ gap: ".5rem", alignItems: "center", marginBottom: ".3rem" }}>
                    <span className="muted">En-tête des établissements et dépôts</span>
                    <select aria-label="En-tête des colonnes d'établissement" value={entete} onChange={(e) => changerEntete(e.target.value as Entete)} style={{ width: "auto" }}>
                      <option value="les-deux">Code et libellé</option><option value="code">Code seulement</option><option value="nom">Libellé seulement</option>
                    </select>
                  </div>
                )}
                {Object.keys(larg).length > 0 && <button type="button" className="btn btn-sm" style={{ marginBottom: ".3rem" }} onClick={() => { setLarg({}); memoriserLarg({}); }}>Largeurs automatiques</button>}
                <div className="tc-groupes">
                {groupes.map((g) => (
                  <div key={g} className="tc-groupe">
                    <h4 style={{ display: "flex", gap: ".4rem", alignItems: "center" }}>{g}
                      <label style={{ fontWeight: 400, textTransform: "none" }}><input type="checkbox" aria-label={`Tout le groupe ${g}`} checked={colonnes.filter((c) => c.groupe === g).every((c) => vis.includes(c.cle))}
                        onChange={(e) => { const cles = colonnes.filter((c) => c.groupe === g).map((c) => c.cle); enregistrer(e.target.checked ? [...vis, ...cles.filter((k) => !vis.includes(k))] : vis.filter((k) => !cles.includes(k))); }} />tout</label></h4>
                    <div className="tc-grille">
                      {colonnes.filter((c) => c.groupe === g).map((c) => (
                        <label key={c.cle}><input type="checkbox" checked={vis.includes(c.cle)} onChange={() => bascule(c.cle)} />{libelle(c)}</label>
                      ))}
                    </div>
                  </div>
                ))}
                </div>
              </div>, document.body
            )}
          </th>
        </tr>
      </thead>
      <tbody>
        {triees.map((l) => {
          const rendre = (x: LigneT, fils = false) => (
            <tr key={x.id} className={fils ? "rs-fils" : undefined}>
              {affichees.map((c, i) => (
                <td key={c.cle} className={[c.num ? "num" : "", c.accent ? "tc-accent" : ""].filter(Boolean).join(" ") || undefined} style={{ ...(x.tons?.[c.cle] ? { color: x.tons[c.cle], fontWeight: 700 } : {}), ...styleLarg(c.cle) }}>
                  {i === 0 && enfants && ((enfants[x.id]?.length ?? 0) > 0 && !fils ? (
                    <button type="button" className="rs-tree" aria-expanded={ouverts.has(x.id)} aria-label={`${ouverts.has(x.id) ? "Masquer" : "Voir"} les articles dimensionnés`} onClick={() => setOuverts((o) => { const n = new Set(o); if (n.has(x.id)) n.delete(x.id); else n.add(x.id); return n; })}>{ouverts.has(x.id) ? "▾" : "▸"}</button>
                  ) : <span className="rs-tree-sp">{fils ? "└" : ""}</span>)}
                  {c.cle === lienCle && x.href ? <Link href={x.href}>{x.cells[c.cle]}</Link> : x.cells[c.cle]}
                  {x.liens?.[c.cle] && <> <Link className="mini-lien" href={x.liens[c.cle].href} title={x.liens[c.cle].titre}>{x.liens[c.cle].label}</Link></>}
                </td>
              ))}
              <td />
            </tr>
          );
          return [rendre(l), ...(ouverts.has(l.id) ? (enfants?.[l.id] ?? []).map((k) => rendre(k, true)) : [])];
        })}
        {!lignes.length && <tr><td colSpan={affichees.length + 1} className="muted">{vide ?? "Aucun résultat."}</td></tr>}
      </tbody>
      {pieds && <tfoot className="tc-pied"><tr className="total">{affichees.map((c) => <td key={c.cle} className={[c.num ? "num" : "", c.accent ? "tc-accent" : ""].filter(Boolean).join(" ") || undefined} title={c.num && pieds[c.cle] && /prix|pmp|cump|co[uû]t/i.test(c.label) ? "Somme des prix de la sélection" : undefined}><b>{pieds[c.cle] ?? ""}</b></td>)}<td /></tr></tfoot>}
    </table>
    </>
  );
}
