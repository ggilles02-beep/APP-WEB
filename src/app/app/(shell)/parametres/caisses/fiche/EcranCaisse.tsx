"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { POS_BLOCKS, POS_FUNCTIONS, type PosBlockKey, type PosBouton, type PosFunctionKey, type PosLayout, type PosTouches } from "@/lib/metiers";
import { ApercuEcran } from "./ApercuEcran";
import { resetEcranCaisse, saveEcranCaisse } from "../../actions";
import { TouchesArticles, type ProdTouche } from "./TouchesArticles";
import type { ArticleRow, SearchConf } from "@/lib/recherche";


/** Onglet « Écran de caisse » de la fiche caisse (GYL 10 déc.) : touches d'articles, boutons de fonction du bas (fonction ou vide), blocs. */
export function EcranCaisse({ caisse, titre, propre, layout, categories, produits: produits0, rows, conf }: {
  caisse: string; titre: string; propre: boolean; layout: PosLayout;
  categories: { id: string; name: string; color: string }[]; produits: ProdTouche[]; rows: ArticleRow[]; conf: SearchConf;
}) {
  const [boutons, setBoutons] = useState<PosBouton[]>(layout.boutons ?? []);
  const [cols, setCols] = useState(layout.colonnesBoutons ?? 3);
  const [touches, setTouches] = useState<Record<string, PosTouches>>(layout.touches ?? {});
  const [produits, setProduits] = useState(produits0);
  const [tileSize, setTileSize] = useState<string>(layout.tileSize);
  const [columns, setColumns] = useState(layout.columns);
  const [thumb, setThumb] = useState(layout.showThumb);
  const [apercu, setApercu] = useState(false);
  const maj = (i: number, p: Partial<PosBouton>) => setBoutons(boutons.map((b, j) => (j === i ? { ...b, ...p } : b)));
  const bouger = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= boutons.length) return;
    const l = [...boutons];
    [l[i], l[j]] = [l[j], l[i]];
    setBoutons(l);
  };
  const choixType = (i: number, v: string) => {
    if (v === "vide") return maj(i, { type: "vide", key: undefined, productId: undefined, label: "" });
    maj(i, { type: "fonction", key: v as PosFunctionKey, productId: undefined, label: POS_FUNCTIONS[v as PosFunctionKey] });
  };

  return (
    <>
      <form action={saveEcranCaisse} className="ec-form">
        <input type="hidden" name="caisse" value={caisse} />
        <input type="hidden" name="boutons" value={JSON.stringify(boutons)} />
        <input type="hidden" name="touches" value={JSON.stringify(touches)} />
        <div className="ec-reglages">
          <div className="field">
            <label htmlFor="portee">Disposition</label>
            <select id="portee" name="portee" defaultValue={propre ? "propre" : "commune"}>
              <option value="propre">Propre à cette caisse</option>
              <option value="commune">Commune aux caisses sans disposition propre</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="colonnesBoutons">Colonnes des boutons</label>
            <select id="colonnesBoutons" name="colonnesBoutons" value={cols} onChange={(e) => setCols(Number(e.target.value))}>
              {[2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="tileSize">Tuiles articles</label>
            <select id="tileSize" name="tileSize" value={tileSize} onChange={(e) => setTileSize(e.target.value)}>
              <option value="xs">Très petites</option>
              <option value="s">Petites</option>
              <option value="m">Moyennes</option>
              <option value="l">Grandes</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="columns">Colonnes d&apos;articles</label>
            <select id="columns" name="columns" value={String(columns)} onChange={(e) => setColumns(Number(e.target.value))}>
              <option value="0">Automatique</option>
              {[3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          <label className="chk-inline"><input type="checkbox" name="showThumb" checked={thumb} onChange={(e) => setThumb(e.target.checked)} /> Pastille avec l&apos;initiale</label>
        </div>
        <fieldset className="ec-blocs">
          <legend>Blocs affichés</legend>
          {(Object.keys(POS_BLOCKS) as PosBlockKey[]).map((k) => (
            <label key={k} className="chk-inline"><input type="checkbox" name={`block_${k}`} defaultChecked={layout.blocks[k]} /> {POS_BLOCKS[k]}</label>
          ))}
        </fieldset>

        <TouchesArticles categories={categories} produits={produits} setProduits={setProduits} rows={rows} conf={conf} touches={touches} setTouches={setTouches} colonnes={columns || 7} />

        <fieldset className="ec-touches">
        <legend>Boutons de fonction (bas de l&apos;écran)</legend>
        <div className="ec-boutons">
          <div className="ec-table">
            <table className="list">
              <thead><tr><th>N°</th><th>Actif</th><th>Fonction</th><th>Libellé</th><th>Couleur</th><th /></tr></thead>
              <tbody>
                {boutons.map((b, i) => {
                  if (b.type === "article") return null;
                  return (
                    <tr key={i} className={b.actif ? "" : "ec-off"}>
                      <td className="num">{i + 1}</td>
                      <td><input type="checkbox" checked={b.actif} onChange={(e) => maj(i, { actif: e.target.checked })} aria-label={`Bouton ${i + 1} actif`} /></td>
                      <td>
                        <select value={b.type === "fonction" ? b.key : b.type} onChange={(e) => choixType(i, e.target.value)} aria-label={`Bouton ${i + 1} : fonction`}>
                          <optgroup label="Fonctions">
                            {(Object.keys(POS_FUNCTIONS) as PosFunctionKey[]).map((k) => <option key={k} value={k}>{POS_FUNCTIONS[k]}</option>)}
                          </optgroup>
                          <option value="vide">Emplacement vide</option>
                        </select>
                      </td>
                      <td>{b.type !== "vide" && <input value={b.label} maxLength={30} onChange={(e) => maj(i, { label: e.target.value })} aria-label={`Bouton ${i + 1} : libellé`} />}</td>
                      <td>{b.type !== "vide" && <input type="color" value={b.color} onChange={(e) => maj(i, { color: e.target.value })} aria-label={`Bouton ${i + 1} : couleur`} />}</td>
                      <td className="ec-act">
                        <button type="button" className="icon-btn" onClick={() => bouger(i, -1)} disabled={!i} aria-label="Monter"><ArrowUp size={14} /></button>
                        <button type="button" className="icon-btn" onClick={() => bouger(i, 1)} disabled={i === boutons.length - 1} aria-label="Descendre"><ArrowDown size={14} /></button>
                        <button type="button" className="icon-btn" onClick={() => setBoutons(boutons.filter((_, j) => j !== i))} aria-label="Retirer"><X size={14} /></button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="row ec-ajout">
              <button type="button" className="btn btn-sm" disabled={boutons.length >= 40} onClick={() => setBoutons([...boutons, { type: "fonction", key: "dernier", label: POS_FUNCTIONS.dernier, color: "#0c3558", actif: true }])}><Plus size={14} /> Bouton fonction</button>
              <button type="button" className="btn btn-sm" disabled={boutons.length >= 40} onClick={() => setBoutons([...boutons, { type: "vide", label: "", color: "#0c3558", actif: true }])}><Plus size={14} /> Emplacement vide</button>
            </div>
          </div>
          <div className="ec-apercu" aria-label="Aperçu des boutons">
            <div className="ec-apercu-grille" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
              {boutons.filter((b) => b.actif && b.type !== "article").map((b, i) =>
                b.type === "vide" ? <span key={i} className="vide" /> : <span key={i} style={{ background: b.color }}>{b.label}</span>,
              )}
            </div>
          </div>
        </div>
        </fieldset>

        <div className="row" style={{ marginTop: ".6rem" }}>
          <button className="btn btn-primary">Enregistrer</button>
          <button type="button" className="btn" onClick={() => setApercu(true)}>Voir l&apos;écran de caisse</button>
          <button className="btn btn-danger" formAction={resetEcranCaisse} formNoValidate>{propre ? "Revenir à la disposition commune" : "Revenir à la disposition par défaut"}</button>
        </div>
        {apercu && (
          <ApercuEcran titre={titre} categories={categories} produits={produits} rows={rows} conf={conf} touches={touches} setTouches={setTouches}
            boutons={boutons} setBoutons={setBoutons} colonnesBoutons={cols} tileSize={tileSize} columns={columns} showThumb={thumb} onClose={() => setApercu(false)} />
        )}
      </form>
    </>
  );
}
