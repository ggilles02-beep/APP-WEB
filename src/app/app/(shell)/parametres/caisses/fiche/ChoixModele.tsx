"use client";
import { useState } from "react";
import { ExternalLink, Plus, X } from "lucide-react";
import type { ModelePeripherique, TypeModele } from "@/lib/catalogue-peripheriques";
import { ajouterModelePeripherique } from "../../actions";

/**
 * Choix du modèle d'un périphérique (GYL 11 déc.) : catalogue des fabricants + modèles ajoutés par le gérant.
 * Le lien mène à la page officielle du fabricant (pilotes, support) : un navigateur n'installe pas de pilote.
 */
export function ChoixModele({ type, name, valeur, modeles, setModeles, onChoix }: {
  type: TypeModele; name: string; valeur: string; modeles: ModelePeripherique[];
  setModeles: (l: ModelePeripherique[]) => void; onChoix?: (m: ModelePeripherique) => void;
}) {
  const [v, setV] = useState(valeur);
  const [ajout, setAjout] = useState(false);
  const [err, setErr] = useState("");
  const [n, setN] = useState({ marque: "", modele: "", protocole: "", connexions: "", pilote: "" });
  const liste = modeles.filter((m) => m.type === type);
  const m = liste.find((x) => x.id === v);
  const marques = [...new Set(liste.filter((x) => !x.perso).map((x) => x.marque))];
  function choisir(id: string) {
    setV(id);
    const x = liste.find((y) => y.id === id);
    if (x) onChoix?.(x);
  }
  async function creer() {
    setErr("");
    const r = await ajouterModelePeripherique({ type, ...n });
    if (!r.ok) return setErr(r.error);
    setModeles(r.perso);
    const nouveau = r.perso[r.perso.length - 1];
    setAjout(false);
    setN({ marque: "", modele: "", protocole: "", connexions: "", pilote: "" });
    if (nouveau) choisir(nouveau.id);
  }
  const champ = (k: keyof typeof n, label: string, ph = "") => (
    <input aria-label={label} placeholder={ph || label} value={n[k]} maxLength={k === "pilote" ? 300 : 60} onChange={(e) => setN((o) => ({ ...o, [k]: e.target.value }))} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); creer(); } }} />
  );
  return (
    <div className="field cm" data-modele={type}>
      <label htmlFor={`${name}_sel`}>Modèle</label>
      <input type="hidden" name={name} value={v} />
      <div className="cm-ligne">
        <select id={`${name}_sel`} value={v} onChange={(e) => choisir(e.target.value)}>
          <option value="">Autre / non listé</option>
          {marques.map((mq) => <optgroup key={mq} label={mq}>{liste.filter((x) => !x.perso && x.marque === mq).map((x) => <option key={x.id} value={x.id}>{x.marque} {x.modele}</option>)}</optgroup>)}
          {liste.some((x) => x.perso) && <optgroup label="Mes modèles">{liste.filter((x) => x.perso).map((x) => <option key={x.id} value={x.id}>{x.marque} {x.modele}</option>)}</optgroup>}
          {v && !m && <option value={v}>{v}</option>}
        </select>
        {m?.pilote && <a className="btn btn-sm cm-pilote" href={m.pilote} target="_blank" rel="noopener noreferrer" title="Pilotes et support du fabricant">Pilote <ExternalLink size={12} /></a>}
        <button type="button" className="btn btn-sm" title="Ajouter un modèle" aria-label="Ajouter un modèle" onClick={() => setAjout((a) => !a)}>{ajout ? <X size={14} /> : <Plus size={14} />}</button>
      </div>
      {m && <small className="cm-info">{[m.protocole, m.connexions].filter(Boolean).join(" · ")}</small>}
      {ajout && (
        <div className="cm-ajout">
          {champ("marque", "Marque")}{champ("modele", "Modèle")}{champ("protocole", "Protocole", "Protocole (ESC/POS…)")}{champ("connexions", "Branchements", "USB, réseau…")}{champ("pilote", "Lien du pilote", "https://…")}
          <button type="button" className="btn btn-sm btn-primary" onClick={creer}>Ajouter</button>
          {err && <span className="error">{err}</span>}
        </div>
      )}
    </div>
  );
}
