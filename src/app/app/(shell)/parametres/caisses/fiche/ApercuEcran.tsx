"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Banknote, CreditCard, Gift, Hash, Maximize2, Monitor, Pause, Percent, Play, Printer, Trash2, UserPlus, UserRound, Wallet, Minimize2, Plus, Save, ShoppingCart, X, Layers } from "lucide-react";
import { ArticleSearch } from "@/components/ArticleSearch";
import type { ArticleRow, SearchConf } from "@/lib/recherche";
import { POS_FUNCTIONS, type PosBlockKey, type PosBouton, type PosFunctionKey, type PosTouches } from "@/lib/metiers";
import { euros } from "@/lib/money";
import { cleTouches, ecrireTouches, touchesDe } from "@/lib/touches";
import { FUNC_ICONS } from "@/app/app/caisse/func-icons";
import { affecterCategorie } from "../../actions";
import type { ProdTouche } from "./TouchesArticles";
import { usePaveReplie } from "@/components/usePaveReplie";

type Choix = { quoi: "touche"; i: number } | { quoi: "bouton"; i: number } | { quoi: "paiement"; i: number } | { quoi: "ranger" } | null;

/**
 * Aperçu modifiable de l'écran de caisse (GYL 11 déc.) : l'écran tel qu'il s'affiche en caisse ;
 * un clic sur une touche article ou sur un bouton du bas ouvre le choix de ce qu'on y met.
 */
export function ApercuEcran(props: {
  titre: string;
  categories: { id: string; name: string; color: string }[];
  produits: ProdTouche[];
  setProduits: (p: ProdTouche[]) => void;
  rows: ArticleRow[];
  conf: SearchConf;
  touches: Record<string, PosTouches>;
  setTouches: (t: Record<string, PosTouches>) => void;
  boutons: PosBouton[];
  setBoutons: (b: PosBouton[]) => void;
  colonnesBoutons: number;
  tileSize: string;
  columns: number;
  showThumb: boolean;
  blocs: Record<PosBlockKey, boolean>;
  modes: { code: string; label: string }[];
  rapides: string[];
  setRapides: (l: string[]) => void;
  largeur: number;
  lignes: number;
  lignesTicket: number;
  setLignesTicket: (n: number) => void;
  setLignes: (n: number) => void;
  setLargeur: (n: number) => void;
  /** Plein écran (sinon affiché dans l'onglet de la fiche caisse). */
  plein: boolean;
  setPlein: (v: boolean) => void;
  /** Aperçu en taille réelle : l'écran de vente avec les réglages en cours (GYL 11 déc.). */
  tailleReelle?: () => void;
}) {
  const { touches, setTouches, boutons, setBoutons, produits } = props;
  const [cat, setCat] = useState<string | null>(null);
  const [choix, setChoix] = useState<Choix>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const [msg, setMsg] = useState("");
  const finTirage = useRef(0);
  const { ref: asideRef, replie: paveReplie, maxLignes } = usePaveReplie<HTMLElement>(props.lignesTicket);
  const tropLignes = maxLignes !== null && props.lignesTicket > maxLignes;
  const k = cleTouches(cat);
  const defauts = useMemo(() => produits.filter((p) => !p.parentId && (!cat || p.categoryId === cat)), [produits, cat]);
  const liste = touchesDe({ touches }, cat, defauts, produits);
  const couleur = (id: string | null) => props.categories.find((c) => c.id === id)?.color ?? "#64748b";

  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === "Escape") (choix ? setChoix(null) : props.setPlein(false)); };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  });

  const ecrire = (l: (ProdTouche | null)[], masquer: string[] = [], demasquer: string[] = []) => setTouches(ecrireTouches(touches, k, l, masquer, demasquer));
  const placer = (i: number, id: string) => {
    const p = produits.find((x) => x.id === id);
    if (!p) return;
    const l = liste.map((x) => (x?.id === id ? null : x));
    while (l.length <= i) l.push(null);
    l[i] = p;
    ecrire(l, [], [id]);
  };
  const deplacer = (a: number, b: number) => {
    if (a === b) return;
    const l = [...liste];
    while (l.length <= b) l.push(null);
    [l[a], l[b]] = [l[b], l[a]];
    ecrire(l);
  };
  const glisser = (i: number) => ({
    draggable: i < liste.length,
    onDragStart: (e: React.DragEvent) => { setDrag(i); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(i)); },
    onDragOver: (e: React.DragEvent) => e.preventDefault(),
    onDrop: (e: React.DragEvent) => { e.preventDefault(); const a = drag ?? Number(e.dataTransfer.getData("text/plain")); setDrag(null); if (Number.isFinite(a)) deplacer(a, i); },
  });
  const majBouton = (i: number, p: Partial<PosBouton>) => setBoutons(boutons.map((b, j) => (j === i ? { ...b, ...p } : b)));
  const bougerBouton = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= boutons.length) return;
    const l = [...boutons];
    [l[i], l[j]] = [l[j], l[i]];
    setBoutons(l);
    setChoix({ quoi: "bouton", i: j });
  };

  const B = props.blocs;
  const exemple = produits.filter((p) => !p.parentId).slice(0, 2);
  const totalEx = exemple.reduce((t, p, i) => t + p.priceCents * (i + 1), 0);
  const nomMode = (m: string) => props.modes.find((x) => x.code === m)?.label ?? m;
  const iconePaiement = (m: string) => (m === "especes" ? <Banknote size={16} /> : m === "cb" || m === "carte" ? <CreditCard size={16} /> : m.includes("bon") || m.includes("cadeau") ? <Gift size={16} /> : <Wallet size={16} />);
  const libres = props.modes.filter((m) => !props.rapides.includes(m.code));
  const bougerPaiement = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= props.rapides.length) return;
    const l = [...props.rapides];
    [l[i], l[j]] = [l[j], l[i]];
    props.setRapides(l);
    setChoix({ quoi: "paiement", i: j });
  };
  const touche = choix?.quoi === "touche" ? liste[choix.i] ?? null : null;
  const bouton = choix?.quoi === "bouton" ? boutons[choix.i] : undefined;

  return (
    <div className={props.plein ? "ec-plein" : "ec-inline"} role={props.plein ? "dialog" : "region"} aria-modal={props.plein || undefined} aria-label="Écran de caisse">
      <div className="pos ec-pos" style={{ "--tk-w": `${props.largeur}px` } as React.CSSProperties}>
        <header className="pos-bar">
          <div className="pos-bar-shop"><b>Écran de caisse</b><small>{props.titre}</small></div>
          <span className="spacer" />
          {msg && <span className="ec-pos-msg">{msg}</span>}
          {cat && <button type="button" className="pos-bar-btn" onClick={() => { setMsg(""); setChoix({ quoi: "ranger" }); }}><Plus size={18} /><span>Articles dans la catégorie</span></button>}
          <span className="ec-lignes" aria-label="Lignes du ticket">
            <button type="button" className="pos-bar-btn" aria-label="Une ligne de ticket de moins" disabled={props.lignesTicket === 0} onClick={() => props.setLignesTicket(props.lignesTicket <= 1 ? 0 : props.lignesTicket - 1)}>−</button>
            <span className={tropLignes ? "ec-trop" : undefined} title={maxLignes !== null ? `Maximum sans défilement sur cet écran : ${maxLignes}` : undefined}>{props.lignesTicket ? `Lignes du ticket : ${props.lignesTicket}` : "Lignes du ticket : auto"}{tropLignes ? ` (max ${maxLignes})` : ""}</span>
            <button type="button" className="pos-bar-btn" aria-label="Une ligne de ticket de plus" disabled={props.lignesTicket >= 30} onClick={() => props.setLignesTicket(Math.max(1, props.lignesTicket + 1))}>+</button>
          </span>
          <span className="ec-lignes" aria-label="Lignes de touches">
            <button type="button" className="pos-bar-btn" aria-label="Une ligne de moins" disabled={props.lignes === 0} onClick={() => props.setLignes(props.lignes <= 1 ? 0 : props.lignes - 1)}>−</button>
            <span>{props.lignes ? `Lignes d'articles : ${props.lignes}` : "Lignes d'articles : auto"}</span>
            <button type="button" className="pos-bar-btn" aria-label="Une ligne de plus" disabled={props.lignes >= 20} onClick={() => props.setLignes(Math.max(1, props.lignes + 1))}>+</button>
          </span>
          <button type="button" className="pos-bar-btn" disabled={!touches[k]} onClick={() => { const t = { ...touches }; delete t[k]; setTouches(t); }}><span>Ordre automatique</span></button>
          <button className="pos-bar-btn ec-pos-save"><Save size={18} /><span>Enregistrer</span></button>
          {props.tailleReelle && <button type="button" className="pos-bar-btn ec-taille-reelle" onClick={props.tailleReelle}><Monitor size={18} /><span>Taille réelle</span></button>}
          <button type="button" className="pos-bar-btn" onClick={() => props.setPlein(!props.plein)}>{props.plein ? <Minimize2 size={18} /> : <Maximize2 size={18} />}<span>{props.plein ? "Réduire" : "Plein écran"}</span></button>
        </header>

        <section className="pos-left">
          <div
            className={`pos-grid size-${props.tileSize}${props.lignes ? " lignes-fixes" : ""}`}
            style={{ ...(props.columns ? { gridTemplateColumns: `repeat(${props.columns}, minmax(0, 1fr))` } : {}), ...(props.lignes ? { "--lignes": props.lignes } : {}) } as React.CSSProperties}
          >
            {[...liste, null].map((p, i) =>
              p ? (
                <button type="button" key={`${i}-${p.id}`} data-touche={i} className="pos-product" style={{ "--cat": couleur(p.categoryId) } as React.CSSProperties} onClick={() => setChoix({ quoi: "touche", i })} {...glisser(i)}>
                  {props.showThumb && <span className="thumb">{p.name.charAt(0).toUpperCase()}</span>}
                  <span className="name">{p.name}</span>
                  <span className="foot"><span className="price">{euros(p.priceCents)}</span></span>
                </button>
              ) : (
                <button type="button" key={`${i}-v`} data-touche={i} className={`ec-pos-vide ${i === liste.length ? "fin" : ""}`} title={i === liste.length ? "Nouvelle touche" : "Touche vide"} onClick={() => setChoix({ quoi: "touche", i })} {...glisser(i)}>
                  {i === liste.length ? <Plus size={18} /> : null}
                </button>
              ),
            )}
          </div>

          <div className="pos-catbar">
            <div className="pos-cats">
              <button type="button" className={!cat ? "active" : ""} style={!cat ? { background: "#0c3558" } : {}} onClick={() => setCat(null)}>Tout</button>
              {props.categories.map((c) => (
                <button type="button" key={c.id} className={cat === c.id ? "active" : ""} style={cat === c.id ? { background: c.color } : {}} onClick={() => setCat(c.id)}>
                  <span className="dot" style={{ background: c.color }} />{c.name}
                </button>
              ))}
            </div>
          </div>

          <div className="pos-funcs ec-pos-funcs" style={{ gridTemplateColumns: `repeat(${props.colonnesBoutons}, minmax(0, 1fr))` }}>
            {boutons.map((b, i) => {
              if (b.type === "article") return null;
              const cl = `${b.type === "vide" ? "ec-pos-fvide" : ""} ${b.actif ? "" : "ec-pos-off"} ${choix?.quoi === "bouton" && choix.i === i ? "sel" : ""}`;
              return (
                <button type="button" key={i} data-bouton={i} className={cl}
                  style={{ "--fc": b.color, ...((b.largeur ?? 1) > 1 ? { gridColumn: `span ${Math.min(b.largeur!, props.colonnesBoutons)}` } : {}) } as React.CSSProperties}
                  onClick={() => { if (Date.now() - finTirage.current > 250) setChoix({ quoi: "bouton", i }); }}>
                  {b.type === "fonction" && b.key ? <>{FUNC_ICONS[b.key]}{b.label}</> : null}
                  <span className="ec-bt-poignee" title="Tirer pour élargir le bouton" onClick={(e) => e.stopPropagation()}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const grille = (e.currentTarget.closest(".pos-funcs") as HTMLElement).getBoundingClientRect().width;
                      const col = grille / props.colonnesBoutons;
                      const x0 = e.clientX, n0 = b.largeur ?? 1;
                      const move = (ev: PointerEvent) => majBouton(i, { largeur: Math.max(1, Math.min(props.colonnesBoutons, n0 + Math.round((ev.clientX - x0) / col))) });
                      const up = () => { finTirage.current = Date.now(); window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
                      window.addEventListener("pointermove", move);
                      window.addEventListener("pointerup", up);
                    }} />
                </button>
              );
            })}
            {boutons.length < 40 && (
              <button type="button" className="ec-pos-fplus" title="Nouveau bouton"
                onClick={() => { setBoutons([...boutons, { type: "vide", label: "", color: "#0c3558", actif: true }]); setChoix({ quoi: "bouton", i: boutons.length }); }}>
                <Plus size={18} />
              </button>
            )}
          </div>
        </section>

        <aside className={`pos-right ec-pos-ticket${props.lignesTicket ? " lignes-ticket" : ""}${paveReplie ? " lignes-hautes" : ""}`} ref={asideRef} style={props.lignesTicket ? ({ "--ltk": props.lignesTicket } as React.CSSProperties) : undefined}>
          <div className="ec-tk-poignee" title="Tirer pour élargir ou réduire le ticket" aria-label="Largeur du ticket"
            onPointerDown={(e) => {
              const x0 = e.clientX, w0 = props.largeur;
              (e.target as HTMLElement).setPointerCapture(e.pointerId);
              const move = (ev: PointerEvent) => props.setLargeur(Math.max(300, Math.min(900, Math.round((w0 + x0 - ev.clientX) / 10) * 10)));
              const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
              window.addEventListener("pointermove", move);
              window.addEventListener("pointerup", up);
            }}><span>{props.largeur} px</span></div>
          <div className="tk">
            <div className="tk-head"><span>Qté</span><span>Article</span><span className="r">TTC</span></div>
            <div className="pos-cart">
              {exemple.map((p, i) => (
                <div key={p.id} className="cart-line"><span className="q">{i + 1}</span><span className="a"><b>{p.name}</b><small>{euros(p.priceCents)}</small></span><b className="r">{euros(p.priceCents * (i + 1))}</b></div>
              ))}
              {Array.from({ length: Math.max(0, props.lignesTicket - exemple.length) }, (_, i) => (
                <div key={`v${i}`} className="cart-line ec-tk-vide"><span className="q">{exemple.length + i + 1}</span><span className="a" /><b className="r" /></div>
              ))}
              {!exemple.length && !props.lignesTicket && <div className="cart-empty"><ShoppingCart size={32} /></div>}
            </div>
          </div>
          <div className="tk-totals">
            <div className="box"><small>Total</small><b>{euros(totalEx)}</b></div>
            <div className="box due"><small>À payer · {exemple.length ? 3 : 0} art.</small><b>{euros(totalEx)}</b></div>
            {B.note && <button type="button" className="note-btn" disabled><Printer size={18} />Devis / note</button>}
          </div>
          <div className="tk-pad">
            <div className="tk-actions">
              {B.keypad && <button type="button" className="tk-padbtn" disabled><Hash size={16} />Pavé</button>}
              {B.park && <button type="button" disabled><Pause size={16} />Attente</button>}
              {B.park && <button type="button" disabled title="Reprise de tickets en attente"><Play size={16} />Reprise</button>}
              {B.discounts && <button type="button" disabled><Percent size={16} />Remise ligne</button>}
              {B.discounts && <button type="button" disabled><Percent size={16} />Remise ticket</button>}
              <button type="button" className="danger" disabled><Trash2 size={16} />Vider</button>
            </div>
            {B.keypad && (
              <div className="tk-keys">
                <div className="buffer"><span className="muted">Quantité ou montant</span></div>
                {["7", "8", "9", "4", "5", "6", "1", "2", "3", "C", "0", ","].map((t) => <button type="button" key={t} disabled>{t === "C" ? "⌫" : t}</button>)}
              </div>
            )}
            <div className="tk-side">
              {B.client && <div className="tk-client"><UserRound size={16} /><span className="tk-client-name muted">Client de passage</span><span className="icon-btn tk-client-plus"><UserPlus size={16} /></span></div>}
              <div className={`tk-pay ec-pos-pay ${B.quickPay ? "" : "ec-pos-off"}`} title={B.quickPay ? undefined : "Bloc « Boutons de paiement rapide » non affiché"}>
                {props.rapides.map((m, i) => (
                  <button type="button" key={`${m}-${i}`} data-paiement={i} className={choix?.quoi === "paiement" && choix.i === i ? "sel" : ""} onClick={() => setChoix({ quoi: "paiement", i })}>{iconePaiement(m)}{nomMode(m)}</button>
                ))}
                {props.modes.length > 1 && <button type="button" className="tk-paymulti" disabled><Layers size={16} />Paiement</button>}
                {props.rapides.length < 12 && libres.length > 0 && (
                  <button type="button" className="ec-pos-fplus" title="Nouveau bouton de paiement" onClick={() => { props.setRapides([...props.rapides, libres[0].code]); setChoix({ quoi: "paiement", i: props.rapides.length }); }}><Plus size={16} /></button>
                )}
              </div>
              <button type="button" className="btn btn-primary btn-lg tk-go" disabled>Encaisser</button>
            </div>
          </div>
        </aside>
      </div>

      {choix?.quoi === "touche" && (
        <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && setChoix(null)}>
          <div className="modal pos-search-win" role="dialog" aria-modal="true" aria-label="Choisir un article">
            <div className="modal-head">
              <h2>Touche {choix.i + 1}{touche ? ` : ${touche.name}` : ""}</h2>
              <button type="button" className="icon-btn" onClick={() => setChoix(null)} aria-label="Fermer"><X size={20} /></button>
            </div>
            <div className="row ec-choix-outils">
              <button type="button" className="btn btn-sm" disabled={!touche} onClick={() => { const l = [...liste]; l[choix.i] = null; ecrire(l, touche ? [touche.id] : []); setChoix(null); }}>Vider la touche</button>
              <button type="button" className="btn btn-sm" disabled={choix.i >= liste.length} onClick={() => { const l = liste.filter((_, j) => j !== choix.i); ecrire(l, touche ? [touche.id] : []); setChoix(null); }}>Supprimer la touche</button>
              <button type="button" className="btn btn-sm" disabled={!touches[k]} onClick={() => { const t = { ...touches }; delete t[k]; setTouches(t); setChoix(null); }}>Ordre automatique</button>
            </div>
            <ArticleSearch rows={props.rows} conf={props.conf} mode="caisse" autoFocus onPick={(r) => { placer(choix.i, r.id); setChoix(null); }} />
          </div>
        </div>
      )}

      {choix?.quoi === "paiement" && props.rapides[choix.i] !== undefined && (
        <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && setChoix(null)}>
          <div className="modal ec-choix-bouton" role="dialog" aria-modal="true" aria-label="Choisir le mode de paiement du bouton">
            <div className="modal-head">
              <h2>Bouton de paiement {choix.i + 1}</h2>
              <button type="button" className="icon-btn" onClick={() => setChoix(null)} aria-label="Fermer"><X size={20} /></button>
            </div>
            <div className="ec-choix-fonctions">
              {props.modes.map((m) => {
                const pris = props.rapides.includes(m.code) && props.rapides[choix.i] !== m.code;
                return (
                  <button type="button" key={m.code} disabled={pris} className={props.rapides[choix.i] === m.code ? "on" : ""}
                    onClick={() => props.setRapides(props.rapides.map((x, j) => (j === choix.i ? m.code : x)))}>
                    {iconePaiement(m.code)}{m.label}
                  </button>
                );
              })}
            </div>
            <div className="row ec-choix-champs">
              <a href="/app/parametres/modes-paiement" target="_blank" rel="noreferrer" className="btn btn-sm">Modes de paiement…</a>
              <span className="spacer" />
              <button type="button" className="icon-btn" disabled={!choix.i} onClick={() => bougerPaiement(choix.i, -1)} aria-label="Avancer"><ArrowLeft size={16} /></button>
              <button type="button" className="icon-btn" disabled={choix.i >= props.rapides.length - 1} onClick={() => bougerPaiement(choix.i, 1)} aria-label="Reculer"><ArrowRight size={16} /></button>
              <button type="button" className="btn btn-sm btn-danger" onClick={() => { props.setRapides(props.rapides.filter((_, j) => j !== choix.i)); setChoix(null); }}>Retirer</button>
              <button type="button" className="btn btn-sm btn-primary" onClick={() => setChoix(null)}>OK</button>
            </div>
          </div>
        </div>
      )}

      {choix?.quoi === "ranger" && cat && (
        <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && setChoix(null)}>
          <div className="modal pos-search-win" role="dialog" aria-modal="true" aria-label="Ranger des articles dans la catégorie">
            <div className="modal-head">
              <h2>Ranger des articles dans « {props.categories.find((c) => c.id === cat)?.name} »</h2>
              <button type="button" className="icon-btn" onClick={() => setChoix(null)} aria-label="Fermer"><X size={20} /></button>
            </div>
            {msg && <p className="ok-inline">{msg}</p>}
            <ArticleSearch rows={props.rows} conf={props.conf} mode="caisse" autoFocus
              onPick={async (r) => {
                const res = await affecterCategorie(r.id, cat);
                if (!res.ok) return;
                props.setProduits(produits.map((p) => (p.id === r.id ? { ...p, categoryId: cat } : p)));
                const t = touches[k];
                if (t) setTouches({ ...touches, [k]: { ordre: t.ordre.includes(r.id) ? t.ordre : [...t.ordre, r.id], masques: (t.masques ?? []).filter((x) => x !== r.id) } });
                setMsg(`« ${r.name} » rangé dans la catégorie.`);
              }} />
          </div>
        </div>
      )}

      {choix?.quoi === "bouton" && bouton && (
        <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && setChoix(null)}>
          <div className="modal ec-choix-bouton" role="dialog" aria-modal="true" aria-label="Choisir la fonction du bouton">
            <div className="modal-head">
              <h2>Bouton {choix.i + 1}</h2>
              <button type="button" className="icon-btn" onClick={() => setChoix(null)} aria-label="Fermer"><X size={20} /></button>
            </div>
            <div className="ec-choix-fonctions">
              {(Object.keys(POS_FUNCTIONS) as PosFunctionKey[]).map((f) => (
                <button type="button" key={f} className={bouton.type === "fonction" && bouton.key === f ? "on" : ""}
                  onClick={() => majBouton(choix.i, { type: "fonction", key: f, productId: undefined, label: POS_FUNCTIONS[f], actif: true })}>
                  {FUNC_ICONS[f]}{POS_FUNCTIONS[f]}
                </button>
              ))}
              <button type="button" className={`vide ${bouton.type === "vide" ? "on" : ""}`} onClick={() => majBouton(choix.i, { type: "vide", key: undefined, productId: undefined, label: "" })}>Emplacement vide</button>
            </div>
            <div className="row ec-choix-champs">
              <label className="chk-inline"><input type="checkbox" checked={bouton.actif} onChange={(e) => majBouton(choix.i, { actif: e.target.checked })} /> Actif</label>
              {bouton.type === "fonction" && (
                <>
                  <input value={bouton.label} maxLength={30} onChange={(e) => majBouton(choix.i, { label: e.target.value })} aria-label="Libellé" placeholder="Libellé" />
                  <input type="color" value={bouton.color} onChange={(e) => majBouton(choix.i, { color: e.target.value })} aria-label="Couleur" />
                </>
              )}
              <select aria-label="Largeur du bouton" value={bouton.largeur ?? 1} onChange={(e) => majBouton(choix.i, { largeur: Number(e.target.value) })}>
                {Array.from({ length: props.colonnesBoutons }, (_, n) => n + 1).map((n) => <option key={n} value={n}>{n === 1 ? "1 colonne" : `${n} colonnes`}</option>)}
              </select>
              <span className="spacer" />
              <button type="button" className="icon-btn" disabled={!choix.i} onClick={() => bougerBouton(choix.i, -1)} aria-label="Avancer"><ArrowLeft size={16} /></button>
              <button type="button" className="icon-btn" disabled={choix.i >= boutons.length - 1} onClick={() => bougerBouton(choix.i, 1)} aria-label="Reculer"><ArrowRight size={16} /></button>
              <button type="button" className="btn btn-sm btn-danger" onClick={() => { setBoutons(boutons.filter((_, j) => j !== choix.i)); setChoix(null); }}>Retirer</button>
              <button type="button" className="btn btn-sm btn-primary" onClick={() => setChoix(null)}>OK</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
