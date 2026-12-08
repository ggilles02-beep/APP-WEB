"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { DocRendu } from "@/components/DocRendu";
import { CHAMPS, colonnesPar, POLICES, type DocConfig, type DocData, type DocModele } from "@/lib/documents";
import { enregistrerModele } from "../actions";

type Texte = "titre" | "intro" | "conditions" | "mentions" | "pied";

export function DocEditeur({ modele, natureLabel, estDefaut, data, logoUrl, ok }: { modele: DocModele; natureLabel: string; estDefaut: boolean; data: DocData; logoUrl: string | null; ok: boolean }) {
  const [c, setC] = useState<DocConfig>(modele.config);
  const [nom, setNom] = useState(modele.fourni ? `${modele.nom} personnalisé` : modele.nom);
  const [onglet, setOnglet] = useState<"page" | "entete" | "lignes" | "textes">("page");
  const [focus, setFocus] = useState<Texte>("intro");
  const refs = useRef<Partial<Record<Texte, HTMLTextAreaElement | HTMLInputElement | null>>>({});
  const set = (p: Partial<DocConfig>) => setC((x) => ({ ...x, ...p }));
  const inserer = (code: string) => {
    const el = refs.current[focus];
    const v = c[focus];
    const pos = el?.selectionStart ?? v.length;
    set({ [focus]: v.slice(0, pos) + code + v.slice(el?.selectionEnd ?? pos) } as Partial<DocConfig>);
    setTimeout(() => { el?.focus(); el?.setSelectionRange(pos + code.length, pos + code.length); }, 0);
  };
  const bouge = (i: number, dir: -1 | 1) => setC((x) => {
    const cols = [...x.colonnes]; const j = i + dir;
    if (j < 0 || j >= cols.length) return x;
    [cols[i], cols[j]] = [cols[j], cols[i]];
    return { ...x, colonnes: cols };
  });
  const zone = (k: Texte, label: string, lignes = 2) => (
    <div className="field">
      <label htmlFor={`t_${k}`}>{label}</label>
      {lignes === 1 ? (
        <input id={`t_${k}`} ref={(e) => { refs.current[k] = e; }} value={c[k]} onFocus={() => setFocus(k)} onChange={(e) => set({ [k]: e.target.value } as Partial<DocConfig>)} />
      ) : (
        <textarea id={`t_${k}`} ref={(e) => { refs.current[k] = e; }} rows={lignes} value={c[k]} onFocus={() => setFocus(k)} onChange={(e) => set({ [k]: e.target.value } as Partial<DocConfig>)} />
      )}
    </div>
  );
  const coche = (label: string, v: boolean, on: (b: boolean) => void) => (
    <label className="docm-coche"><input type="checkbox" checked={v} onChange={(e) => on(e.target.checked)} /> {label}</label>
  );
  const choix = <T extends string>(id: string, label: string, v: T, opts: [T, string][], on: (x: T) => void) => (
    <div className="field"><label htmlFor={id}>{label}</label>
      <select id={id} value={v} onChange={(e) => on(e.target.value as T)}>{opts.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
    </div>
  );

  return (
    <>
      <div className="row" style={{ alignItems: "center" }}>
        <h1 style={{ margin: 0 }}>Modèle de document · {natureLabel}</h1>
        <Link href={`/app/parametres/documents?nature=${modele.nature}`} className="btn btn-sm">← Tous les modèles</Link>
      </div>
      {ok && <p className="ok">✅ Modèle enregistré.</p>}
      {modele.fourni && <p className="muted">Modèle fourni « {modele.nom} » : à l&apos;enregistrement, une copie personnalisée est créée ; l&apos;original reste disponible.</p>}
      <form action={enregistrerModele} className="docm-edit">
        <input type="hidden" name="id" value={modele.fourni ? "" : modele.id} />
        <input type="hidden" name="nature" value={modele.nature} />
        <input type="hidden" name="config" value={JSON.stringify(c)} />
        <div className="docm-reglages card">
          <div className="field"><label htmlFor="nom">Nom du modèle</label><input id="nom" name="nom" value={nom} onChange={(e) => setNom(e.target.value)} /></div>
          <label className="docm-coche"><input type="checkbox" name="defaut" defaultChecked={estDefaut} /> Modèle par défaut pour « {natureLabel} »</label>
          <div className="docm-onglets" role="tablist">
            {([["page", "Page et style"], ["entete", "En-tête"], ["lignes", "Colonnes et totaux"], ["textes", "Textes"]] as const).map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={onglet === k} className={onglet === k ? "active" : ""} onClick={() => setOnglet(k)}>{l}</button>
            ))}
          </div>

          {onglet === "page" && (
            <div className="docm-grille">
              {choix("papier", "Papier", c.papier, [["A4", "A4"], ["A5", "A5"], ["Letter", "Lettre US"]], (papier) => set({ papier }))}
              {choix("orientation", "Orientation", c.orientation, [["portrait", "Portrait"], ["paysage", "Paysage"]], (orientation) => set({ orientation }))}
              <div className="field"><label htmlFor="marges">Marges (mm)</label><input id="marges" type="number" min={5} max={30} value={c.marges} onChange={(e) => set({ marges: Number(e.target.value) || 15 })} /></div>
              {choix("style", "Présentation", c.style, [["classique", "Classique"], ["moderne", "Moderne (bandeaux de couleur)"], ["encadre", "Encadré"]], (style) => set({ style }))}
              {choix("police", "Police", c.police, POLICES.map((p) => [p, p] as [string, string]), (police) => set({ police }))}
              <div className="field"><label htmlFor="taille">Taille du texte (px)</label><input id="taille" type="number" min={9} max={16} value={c.taille} onChange={(e) => set({ taille: Number(e.target.value) || 12 })} /></div>
              <div className="field"><label htmlFor="couleur">Couleur principale</label><input id="couleur" type="color" value={c.couleur} onChange={(e) => set({ couleur: e.target.value })} /></div>
              <div className="field"><label htmlFor="couleurTexte">Couleur du texte</label><input id="couleurTexte" type="color" value={c.couleurTexte} onChange={(e) => set({ couleurTexte: e.target.value })} /></div>
              {choix("langue", "Langue des libellés", c.langue, [["fr", "Français"], ["en", "Anglais"], ["es", "Espagnol"]], (langue) => set({ langue, colonnes: c.colonnes.map((k) => ({ ...k, label: colonnesPar(modele.nature, langue).find((x) => x.key === k.key)!.label })) }))}
            </div>
          )}

          {onglet === "entete" && (
            <>
              <h3>Logo</h3>
              {coche("Afficher le logo (celui du ticket, Paramètres › Administration)", c.logo.afficher, (afficher) => set({ logo: { ...c.logo, afficher } }))}
              {!logoUrl && <p className="muted">Aucun logo n&apos;est encore enregistré.</p>}
              <div className="docm-grille">
                {choix("logoPos", "Position", c.logo.position, [["gauche", "À gauche"], ["centre", "Au centre"], ["droite", "À droite"]], (position) => set({ logo: { ...c.logo, position } }))}
                <div className="field"><label htmlFor="logoH">Hauteur (px)</label><input id="logoH" type="number" min={20} max={160} value={c.logo.hauteur} onChange={(e) => set({ logo: { ...c.logo, hauteur: Number(e.target.value) || 60 } })} /></div>
              </div>
              <h3>Coordonnées de l&apos;entreprise</h3>
              {coche("Afficher les coordonnées", c.emetteur.afficher, (afficher) => set({ emetteur: { ...c.emetteur, afficher } }))}
              <div className="docm-coches">
                {coche("Adresse", c.emetteur.adresse, (adresse) => set({ emetteur: { ...c.emetteur, adresse } }))}
                {coche("Téléphone", c.emetteur.telephone, (telephone) => set({ emetteur: { ...c.emetteur, telephone } }))}
                {coche("SIRET", c.emetteur.siret, (siret) => set({ emetteur: { ...c.emetteur, siret } }))}
                {coche("N° TVA", c.emetteur.tva, (tva) => set({ emetteur: { ...c.emetteur, tva } }))}
              </div>
              <div className="field"><label htmlFor="emTexte">Texte libre sous les coordonnées (site, e-mail, capital…)</label><textarea id="emTexte" rows={2} value={c.emetteur.texte} onChange={(e) => set({ emetteur: { ...c.emetteur, texte: e.target.value } })} /></div>
              {choix("dest", "Bloc du destinataire", c.destinataire, [["droite", "À droite"], ["gauche", "À gauche (enveloppe à fenêtre à gauche)"]], (destinataire) => set({ destinataire }))}
            </>
          )}

          {onglet === "lignes" && (
            <>
              <h3>Colonnes</h3>
              <table className="list grille-saisie">
                <thead><tr><th>Afficher</th><th>Libellé</th><th>Ordre</th></tr></thead>
                <tbody>
                  {c.colonnes.map((k, i) => (
                    <tr key={k.key}>
                      <td><input type="checkbox" aria-label={`Afficher ${k.label}`} checked={k.visible} onChange={(e) => set({ colonnes: c.colonnes.map((x) => (x.key === k.key ? { ...x, visible: e.target.checked } : x)) })} /></td>
                      <td><input aria-label={`Libellé ${k.key}`} value={k.label} onChange={(e) => set({ colonnes: c.colonnes.map((x) => (x.key === k.key ? { ...x, label: e.target.value } : x)) })} /></td>
                      <td>
                        <button type="button" className="icon-btn" aria-label="Monter" onClick={() => bouge(i, -1)} disabled={i === 0}><ArrowUp size={15} /></button>
                        <button type="button" className="icon-btn" aria-label="Descendre" onClick={() => bouge(i, 1)} disabled={i === c.colonnes.length - 1}><ArrowDown size={15} /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <h3>Totaux</h3>
              <div className="docm-coches">
                {coche("Détail de la TVA par taux", c.totaux.detailTva, (detailTva) => set({ totaux: { ...c.totaux, detailTva } }))}
                {coche("Total HT", c.totaux.ht, (ht) => set({ totaux: { ...c.totaux, ht } }))}
                {coche("Total TVA", c.totaux.tva, (tva) => set({ totaux: { ...c.totaux, tva } }))}
                {coche("Total TTC", c.totaux.ttc, (ttc) => set({ totaux: { ...c.totaux, ttc } }))}
              </div>
            </>
          )}

          {onglet === "textes" && (
            <>
              <div className="docm-champs">
                <small>Insérer un champ dans la zone choisie :</small>
                {CHAMPS.map((ch) => <button key={ch.code} type="button" className="btn btn-sm" title={ch.label} onClick={() => inserer(ch.code)}>{ch.label}</button>)}
              </div>
              {zone("titre", "Titre", 1)}
              {zone("intro", "Texte d'introduction (au-dessus des lignes)")}
              {zone("conditions", "Conditions (paiement, livraison, validité)")}
              {zone("mentions", "Mentions légales", 3)}
              {zone("pied", "Pied de page", 1)}
              <div className="docm-coches">
                {coche("Cadre de signature", c.signature, (signature) => set({ signature }))}
                {coche("Numéro de page", c.numeroPage, (numeroPage) => set({ numeroPage }))}
              </div>
            </>
          )}

          <div className="soc-actions" style={{ marginTop: "1rem" }}>
            <button className="btn btn-primary">{modele.fourni ? "Enregistrer comme mon modèle" : "Enregistrer le modèle"}</button>
            <Link href={`/app/parametres/documents?nature=${modele.nature}`} className="btn">Annuler</Link>
          </div>
        </div>
        <div className="docm-apercu">
          <small className="muted">Aperçu avec une pièce d&apos;exemple</small>
          <div className="docm-feuille"><DocRendu c={c} d={data} logoUrl={logoUrl} apercu /></div>
        </div>
      </form>
    </>
  );
}
