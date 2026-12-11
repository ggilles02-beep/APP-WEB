"use client";
// Paramètres › Modèles d'édition › Étiquettes : modèles proposés et modèles de l'entreprise, format, informations imprimées,
// tailles, et placement libre des champs à la souris (GYL 10 déc.).
import { useEffect, useRef, useState } from "react";
import { ecrirePreference } from "@/app/app/preferences-actions";
import {
  ELEMENTS, FORMATS_COURANTS, MODELES_DEFAUT, cssModele, htmlEtiquette, htmlPlanches, lireModele, marges, positionsDepart, tailleAuto,
  type CleElement, type DonneeEtq, type ModeleEtq, type PosChamp,
} from "@/lib/etiquettes-modeles";

const CLE_MODELES = "etiquettes_modeles";
const MM_PX = 96 / 25.4;
export const EXEMPLE: DonneeEtq = { name: "Article exemple", dims: "M / Bleu", sku: "AR0001", marque: "Marque", fournisseur: "Fournisseur", famille: "Famille", code: "3760123456784", priceCents: 1990, poids: false, promoCents: 1490, dlc: new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10), contenance: 0.5 };
const r1 = (n: number) => Math.round(n * 10) / 10;

/** Vignette d'un modèle : une étiquette exemple, réduite. */
export function Vignette({ m, commerce, largeur = 230 }: { m: ModeleEtq; commerce: string; largeur?: number }) {
  const z = Math.min(largeur / (m.format.w * MM_PX), (largeur > 300 ? 300 : 120) / (m.format.h * MM_PX), 3);
  const id = `v-${m.id.replace(/[^\w-]/g, "")}`;
  return (
    <div className={`etqv ${id}`}>
      <style>{cssModele(m, `.${id}`)}</style>
      <div style={{ zoom: z }} dangerouslySetInnerHTML={{ __html: htmlEtiquette(m, EXEMPLE, commerce) }} />
    </div>
  );
}

/** Éditeur visuel : les champs se déplacent et se redimensionnent à la souris. */
function Placement({ m, commerce, onChange, sel, setSel }: { m: ModeleEtq; commerce: string; onChange: (pos: Partial<Record<CleElement, PosChamp>>) => void; sel: CleElement | null; setSel: (k: CleElement | null) => void }) {
  const f = m.format;
  const z = Math.min(620 / (f.w * MM_PX), 360 / (f.h * MM_PX), 6);
  const pos = m.pos ?? {};
  const glisse = useRef<{ k: CleElement; mode: "move" | "size"; x0: number; y0: number; p: PosChamp } | null>(null);
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const g = glisse.current;
      if (!g) return;
      const dx = (e.clientX - g.x0) / (MM_PX * z), dy = (e.clientY - g.y0) / (MM_PX * z);
      const p = { ...g.p };
      if (g.mode === "move") { p.x = r1(Math.max(0, Math.min(f.w - p.w, g.p.x + dx))); p.y = r1(Math.max(0, Math.min(f.h - p.h, g.p.y + dy))); }
      else { p.w = r1(Math.max(2, Math.min(f.w - p.x, g.p.w + dx))); p.h = r1(Math.max(1.5, Math.min(f.h - p.y, g.p.h + dy))); }
      onChange({ ...pos, [g.k]: p });
    };
    const up = () => { glisse.current = null; };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
  });
  const debut = (k: CleElement, mode: "move" | "size") => (e: React.PointerEvent) => { e.preventDefault(); e.stopPropagation(); setSel(k); glisse.current = { k, mode, x0: e.clientX, y0: e.clientY, p: { ...pos[k]! } }; };
  const label = (k: CleElement) => ELEMENTS.find((x) => x.key === k)?.label ?? k;
  return (
    <div className="etq-placement" onPointerDown={() => setSel(null)}>
      <style>{cssModele(m, ".etq-placement")}</style>
      <div className="etq-zoom" style={{ zoom: z }}>
        <div className="etq-calque" dangerouslySetInnerHTML={{ __html: htmlEtiquette(m, EXEMPLE, commerce) }} />
        {(Object.keys(pos) as CleElement[]).filter((k) => m.contenu[k]).map((k) => {
          const p = pos[k]!;
          return (
            <div key={k} className={`etq-poignee${sel === k ? " sel" : ""}`} style={{ left: `${p.x}mm`, top: `${p.y}mm`, width: `${p.w}mm`, height: `${p.h}mm` }} onPointerDown={debut(k, "move")} title={label(k)}>
              <span className="etq-coin" onPointerDown={debut(k, "size")} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function EditeurEtiquettes({ modelesEntreprise, commerce }: { modelesEntreprise: unknown; commerce: string }) {
  const [persos, setPersos] = useState<ModeleEtq[]>(() => (Array.isArray(modelesEntreprise) ? modelesEntreprise.map(lireModele).filter((m): m is ModeleEtq => !!m) : []));
  const [m, setM] = useState<ModeleEtq | null>(null);
  const [modifie, setModifie] = useState(false);
  const [sel, setSel] = useState<CleElement | null>(null);
  const [msg, setMsg] = useState("");
  const ouvrir = (x: ModeleEtq) => { setM(structuredClone(x)); setModifie(false); setSel(null); setMsg(""); window.scrollTo({ top: 0 }); };
  const maj = (f: (x: ModeleEtq) => void) => { if (!m) return; const x = structuredClone(m); f(x); setM(x); setModifie(true); setMsg(""); };
  const num = (v: string) => { const n = Number(v.replace(",", ".")); return isFinite(n) ? n : 0; };

  const sauver = async (liste: ModeleEtq[]) => { await ecrirePreference(CLE_MODELES, liste); setPersos(liste); };
  const enregistrer = async () => {
    if (!m) return;
    const nouveau = !!m.defaut || !persos.some((x) => x.id === m.id);
    const x: ModeleEtq = { ...structuredClone(m), defaut: undefined, id: nouveau ? `p-${Date.now().toString(36)}` : m.id };
    await sauver(nouveau ? [...persos, x] : persos.map((y) => (y.id === x.id ? x : y)));
    setM(x); setModifie(false); setMsg(`Modèle « ${x.nom} » enregistré.`);
  };
  const dupliquer = async (x: ModeleEtq) => {
    const c: ModeleEtq = { ...structuredClone(x), id: `p-${Date.now().toString(36)}`, nom: `${x.nom} (copie)`, defaut: undefined };
    await sauver([...persos, c]); ouvrir(c); setMsg(`Copie « ${c.nom} » créée : règle-la puis enregistre.`);
  };
  const supprimer = async (x: ModeleEtq) => { await sauver(persos.filter((y) => y.id !== x.id)); if (m?.id === x.id) setM(null); };

  const carte = (x: ModeleEtq) => (
    <div key={x.id} className={`docm-carte etq-carte${m?.id === x.id ? " defaut" : ""}`}>
      <button type="button" className="docm-vignette" onClick={() => ouvrir(x)} aria-label={`Régler ${x.nom}`}><Vignette m={x} commerce={commerce} /></button>
      <div className="docm-info"><b>{x.nom}</b><span className="muted">{x.format.planche ? `A4 · ${x.format.cols} × ${x.format.rows}` : "Rouleau"} · {x.format.w} × {x.format.h} mm</span></div>
      <div className="docm-actions">
        <button type="button" className="btn btn-sm btn-primary" onClick={() => ouvrir(x)}>{x.defaut ? "Personnaliser" : "Modifier"}</button>
        <button type="button" className="btn btn-sm" onClick={() => dupliquer(x)}>Dupliquer</button>
        {!x.defaut && <button type="button" className="btn btn-sm btn-danger" onClick={() => supprimer(x)}>Supprimer</button>}
      </div>
    </div>
  );

  if (!m) {
    return (
      <div className="se-page">
        {msg && <p className="ok">✅ {msg}</p>}
        {persos.length > 0 && <><h2 className="se-h">Modèles de l&apos;entreprise</h2><div className="docm-liste">{persos.map(carte)}</div></>}
        <h2 className="se-h">Modèles proposés</h2>
        <div className="docm-liste">{MODELES_DEFAUT.map(carte)}</div>
      </div>
    );
  }

  const f = m.format;
  const g = marges(f);
  const p = sel ? m.pos?.[sel] : undefined;
  const majPos = (k: CleElement, q: Partial<PosChamp>) => maj((x) => { x.pos = { ...(x.pos ?? {}), [k]: { ...x.pos![k]!, ...q } }; });
  return (
    <div className="se-page etq-editeur">
      <div className="se-actions">
        <button type="button" className="btn" onClick={() => setM(null)}>← Tous les modèles</button>
        <input value={m.nom} onChange={(e) => maj((x) => { x.nom = e.target.value.slice(0, 80); })} aria-label="Nom du modèle" style={{ width: "18rem" }} />
        <button type="button" className="btn btn-primary" onClick={enregistrer} disabled={!modifie && !m.defaut}>{m.defaut ? "Enregistrer comme modèle de l'entreprise" : "Enregistrer"}</button>
        {modifie && <button type="button" className="btn" onClick={() => ouvrir([...MODELES_DEFAUT, ...persos].find((x) => x.id === m.id) ?? m)}>Annuler les changements</button>}
        {modifie && <span className="badge">modifié</span>}
        {msg && <span className="ok-txt">✅ {msg}</span>}
      </div>
      <section className="card">
        <h2 className="se-h">Format</h2>
        <div className="etq-ligne">
          <label>Format courant
            <select value="" onChange={(e) => { const fc = FORMATS_COURANTS[Number(e.target.value)]; if (fc) maj((x) => { x.format = { ...fc.f }; if (x.libre) x.pos = positionsDepart(x); }); }}>
              <option value="">Choisir…</option>
              {FORMATS_COURANTS.map((fc, i) => <option key={i} value={i}>{fc.label}</option>)}
            </select>
          </label>
          <label>Type
            <select value={f.planche ? "a4" : "rl"} onChange={(e) => maj((x) => { x.format.planche = e.target.value === "a4"; if (!x.format.planche) { x.format.cols = 1; x.format.rows = 1; } })}>
              <option value="a4">Planche A4</option><option value="rl">Rouleau</option>
            </select>
          </label>
          <label>Largeur <input className="mm" inputMode="decimal" value={f.w} onChange={(e) => maj((x) => { x.format.w = num(e.target.value); })} /> mm</label>
          <label>Hauteur <input className="mm" inputMode="decimal" value={f.h} onChange={(e) => maj((x) => { x.format.h = num(e.target.value); })} /> mm</label>
          {f.planche && <>
            <label>Colonnes <input className="mm" inputMode="numeric" value={f.cols} onChange={(e) => maj((x) => { x.format.cols = Math.max(1, Math.min(12, Math.round(num(e.target.value)))); })} /></label>
            <label>Lignes <input className="mm" inputMode="numeric" value={f.rows} onChange={(e) => maj((x) => { x.format.rows = Math.max(1, Math.min(30, Math.round(num(e.target.value)))); })} /></label>
            <label>Marge haut <input className="mm" inputMode="decimal" placeholder={g.mh.toFixed(1)} value={f.mh ?? ""} onChange={(e) => maj((x) => { x.format.mh = e.target.value === "" ? undefined : num(e.target.value); })} /> mm</label>
            <label>Marge gauche <input className="mm" inputMode="decimal" placeholder={g.mg.toFixed(1)} value={f.mg ?? ""} onChange={(e) => maj((x) => { x.format.mg = e.target.value === "" ? undefined : num(e.target.value); })} /> mm</label>
            <label>Espace horiz. <input className="mm" inputMode="decimal" value={f.eh} onChange={(e) => maj((x) => { x.format.eh = num(e.target.value); })} /> mm</label>
            <label>Espace vert. <input className="mm" inputMode="decimal" value={f.ev} onChange={(e) => maj((x) => { x.format.ev = num(e.target.value); })} /> mm</label>
          </>}
          <label className="chk se-chk"><input type="checkbox" checked={!!m.cadre} onChange={(e) => maj((x) => { x.cadre = e.target.checked; })} /><span>Cadre imprimé</span></label>
        </div>
        {f.planche && g.deborde && <p className="err-txt">Les étiquettes dépassent de la feuille A4 ({g.largeur.toFixed(1)} × {g.hauteur.toFixed(1)} mm).</p>}
      </section>
      <div className="etq-2col">
        <section className="card">
          <h2 className="se-h">Informations imprimées</h2>
          <table className="list se-table etq-champs">
            <thead><tr><th>Information</th><th className="num">Taille</th>{m.libre && <><th>Alignement</th><th>Gras</th></>}</tr></thead>
            <tbody>
              {ELEMENTS.map((x) => {
                const k = x.key as CleElement;
                const on = !!m.contenu[k];
                const q = m.pos?.[k];
                return (
                  <tr key={k} className={sel === k ? "sel" : ""} onClick={() => on && m.libre && setSel(k)}>
                    <td><label className="chk se-chk"><input type="checkbox" checked={on} onChange={(e) => maj((y) => { y.contenu[k] = e.target.checked; if (y.libre && e.target.checked && !y.pos?.[k]) y.pos = { ...(y.pos ?? {}), [k]: positionsDepart(y)[k] ?? { x: 1, y: 1, w: y.format.w - 2, h: 4 } }; })} /><span>{x.label}</span></label>
                      {k === "bandeau" && on && <input value={m.bandeau ?? "PROMO"} onChange={(e) => maj((y) => { y.bandeau = e.target.value.slice(0, 30); })} style={{ width: "6rem", marginLeft: ".4rem" }} aria-label="Texte du bandeau" />}</td>
                    <td className="num">{on && <><input className="pt" inputMode="decimal" value={m.tailles[k] ?? ""} placeholder={String(tailleAuto(k, f.h))} aria-label={`Taille : ${x.label}`} onChange={(e) => maj((y) => { const v = num(e.target.value); if (!v) delete y.tailles[k]; else y.tailles[k] = v; })} /> {k === "barre" ? "%" : "pt"}</>}</td>
                    {m.libre && <>
                      <td>{on && q && <select value={q.align ?? "centre"} onChange={(e) => majPos(k, { align: e.target.value as PosChamp["align"] })} aria-label={`Alignement : ${x.label}`}><option value="gauche">Gauche</option><option value="centre">Centre</option><option value="droite">Droite</option></select>}</td>
                      <td>{on && q && k !== "barre" && <input type="checkbox" checked={q.gras ?? ["libelle", "prix", "bandeau", "dlc"].includes(k)} onChange={(e) => majPos(k, { gras: e.target.checked })} aria-label={`Gras : ${x.label}`} />}</td>
                    </>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
        <section className="card">
          <h2 className="se-h">
            Mise en page
            <span className="cf-kind etq-mode-place">
              <label className={!m.libre ? "on" : ""}><input type="radio" checked={!m.libre} onChange={() => maj((x) => { x.libre = false; })} />Automatique</label>
              <label className={m.libre ? "on" : ""}><input type="radio" checked={!!m.libre} onChange={() => maj((x) => { x.libre = true; if (!x.pos || !Object.keys(x.pos).length) x.pos = positionsDepart(x); })} />Champs déplaçables</label>
            </span>
            {!m.libre && <label className="chk se-chk"><span>Alignement</span><select value={m.align} onChange={(e) => maj((x) => { x.align = e.target.value === "gauche" ? "gauche" : "centre"; })}><option value="centre">Centré</option><option value="gauche">À gauche</option></select></label>}
            {m.libre && <button type="button" className="btn btn-sm" onClick={() => maj((x) => { x.pos = positionsDepart(x); })}>Replacer les champs</button>}
          </h2>
          {m.libre ? (
            <>
              <Placement m={m} commerce={commerce} sel={sel} setSel={setSel} onChange={(pos) => { const x = structuredClone(m); x.pos = pos; setM(x); setModifie(true); }} />
              {sel && p && (
                <div className="etq-ligne etq-sel">
                  <b>{ELEMENTS.find((x) => x.key === sel)?.label}</b>
                  <label>X <input className="mm" inputMode="decimal" value={p.x} onChange={(e) => majPos(sel, { x: num(e.target.value) })} /></label>
                  <label>Y <input className="mm" inputMode="decimal" value={p.y} onChange={(e) => majPos(sel, { y: num(e.target.value) })} /></label>
                  <label>Largeur <input className="mm" inputMode="decimal" value={p.w} onChange={(e) => majPos(sel, { w: num(e.target.value) })} /></label>
                  <label>Hauteur <input className="mm" inputMode="decimal" value={p.h} onChange={(e) => majPos(sel, { h: num(e.target.value) })} /> mm</label>
                </div>
              )}
            </>
          ) : (
            <div className="etq-placement"><Vignette m={m} commerce={commerce} largeur={560} /></div>
          )}
          {f.planche && (
            <details className="etq-planche-ap">
              <summary>Aperçu de la planche</summary>
              <div className="etq-apercu a4">
                <style>{cssModele(m, ".etq-planche-ap")}</style>
                <div className="etq-feuille" style={{ padding: `${g.mh}mm 0 0 ${g.mg}mm` }} dangerouslySetInnerHTML={{ __html: htmlPlanches(m, Array.from({ length: f.cols * f.rows }, () => htmlEtiquette(m, EXEMPLE, commerce)))[0] ?? "" }} />
              </div>
            </details>
          )}
        </section>
      </div>
    </div>
  );
}
