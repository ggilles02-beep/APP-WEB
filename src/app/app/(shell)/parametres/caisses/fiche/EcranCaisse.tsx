"use client";

import { useEffect, useState } from "react";
import { POS_BLOCKS, type PosBlockKey, type PosBouton, type PosLayout, type PosTouches } from "@/lib/metiers";
import { ApercuEcran } from "./ApercuEcran";
import { resetEcranCaisse, saveEcranCaisse } from "../../actions";
import type { ProdTouche } from "./TouchesArticles";
import type { ArticleRow, SearchConf } from "@/lib/recherche";


/** Onglet « Écran de caisse » de la fiche caisse (GYL 10 déc.) : touches d'articles, boutons de fonction du bas (fonction ou vide), blocs. */
export function EcranCaisse({ caisse, titre, modes, propre, layout, categories, produits: produits0, rows, conf }: {
  caisse: string; titre: string; modes: { code: string; label: string }[]; propre: boolean; layout: PosLayout;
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
  const [blocs, setBlocs] = useState(layout.blocks);
  const [lignesTicket, setLignesTicket] = useState<number>(layout.lignesTicket ?? 0);
  const [lignes, setLignes] = useState<number>(layout.lignesTouches ?? 0);
  const [largeur, setLargeur] = useState<number>(layout.largeurTicket ?? 450);
  const [rapides, setRapides] = useState<string[]>(layout.paiementsRapides?.length ? layout.paiementsRapides.filter((m) => modes.some((x) => x.code === m)) : modes.slice(0, 3).map((m) => m.code));
  // Aperçu en taille réelle (GYL 11 déc.) : l'écran de vente réel, avec les réglages en cours même non enregistrés.
  const [reel, setReel] = useState(false);
  const ouvrirReel = () => {
    const l: Partial<PosLayout> = {
      boutons, colonnesBoutons: cols, touches, tileSize: tileSize as PosLayout["tileSize"], columns, showThumb: thumb, blocks: blocs, paiementsRapides: rapides,
      lignesTicket: lignesTicket || undefined, lignesTouches: lignes || undefined, largeurTicket: largeur,
    };
    window.sessionStorage.setItem(`apercu-ecran:${caisse}`, JSON.stringify(l));
    setReel(true);
  };
  useEffect(() => {
    if (!reel) return;
    const m = (e: MessageEvent) => { if (e.origin === window.location.origin && e.data?.type === "fermer-apercu-caisse") setReel(false); };
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setReel(false); };
    window.addEventListener("message", m); window.addEventListener("keydown", k);
    document.documentElement.style.overflow = "hidden";
    return () => { window.removeEventListener("message", m); window.removeEventListener("keydown", k); document.documentElement.style.overflow = ""; };
  }, [reel]);

  return (
    <>
      <form action={saveEcranCaisse} className="ec-form">
        <input type="hidden" name="caisse" value={caisse} />
        <input type="hidden" name="boutons" value={JSON.stringify(boutons)} />
        <input type="hidden" name="touches" value={JSON.stringify(touches)} />
        <input type="hidden" name="paiementsRapides" value={JSON.stringify(rapides)} />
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
          <div className="field">
            <label htmlFor="lignesTicket">Lignes du ticket</label>
            <select id="lignesTicket" name="lignesTicket" value={lignesTicket} onChange={(e) => setLignesTicket(Number(e.target.value))}>
              <option value={0}>Automatique</option>
              {Array.from({ length: 30 }, (_, n) => n + 1).map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="lignesTouches">Lignes d&apos;articles</label>
            <select id="lignesTouches" name="lignesTouches" value={lignes} onChange={(e) => setLignes(Number(e.target.value))}>
              <option value={0}>Automatique</option>
              {Array.from({ length: 20 }, (_, n) => n + 1).map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="largeurTicket">Largeur du ticket (px)</label>
            <input id="largeurTicket" name="largeurTicket" type="number" min={300} max={900} step={10} size={5} value={largeur} onChange={(e) => setLargeur(Number(e.target.value) || 450)} />
          </div>
          <label className="chk-inline"><input type="checkbox" name="showThumb" checked={thumb} onChange={(e) => setThumb(e.target.checked)} /> Pastille avec l&apos;initiale</label>
        </div>
        <fieldset className="ec-blocs">
          <legend>Blocs affichés</legend>
          {(Object.keys(POS_BLOCKS) as PosBlockKey[]).map((k) => (
            <label key={k} className="chk-inline"><input type="checkbox" name={`block_${k}`} checked={blocs[k]} onChange={(e) => setBlocs({ ...blocs, [k]: e.target.checked })} /> {POS_BLOCKS[k]}</label>
          ))}
        </fieldset>

        <ApercuEcran titre={titre} categories={categories} produits={produits} setProduits={setProduits} rows={rows} conf={conf} touches={touches} setTouches={setTouches}
          boutons={boutons} setBoutons={setBoutons} colonnesBoutons={cols} tileSize={tileSize} columns={columns} showThumb={thumb} blocs={blocs} modes={modes} rapides={rapides} setRapides={setRapides} largeur={largeur} setLargeur={setLargeur} lignes={lignes} setLignes={setLignes} lignesTicket={lignesTicket} setLignesTicket={setLignesTicket} plein={apercu} setPlein={setApercu} tailleReelle={ouvrirReel} />
        {reel && (
          <div className="apercu-reel" role="dialog" aria-modal="true" aria-label="Aperçu en taille réelle de l'écran de caisse">
            <iframe src={`/app/caisse?apercu=${encodeURIComponent(caisse)}`} title="Aperçu en taille réelle" />
          </div>
        )}

        <div className="row" style={{ marginTop: ".6rem" }}>
          <button className="btn btn-primary">Enregistrer</button>
          <button className="btn btn-danger" formAction={resetEcranCaisse} formNoValidate>{propre ? "Revenir à la disposition commune" : "Revenir à la disposition par défaut"}</button>
        </div>
      </form>
    </>
  );
}
