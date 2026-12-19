"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, Check, ChefHat, ChevronLeft, Minus, NotebookPen, Plus, Printer, Receipt, Send, Trash2, Users, X } from "lucide-react";
import { euros } from "@/lib/money";
import type { GroupeOptions } from "@/lib/groupes-options";
import { separerTables, transfererTable } from "../../caisse/salle-actions";
import { SeparerAddition } from "../../caisse/SeparerAddition";
import { PaveQte } from "../PaveQte";
import { nomTemps, suivant, tempsGroupe } from "@/lib/temps-service";
import { demanderAddition, enregistrerCommande, envoyerCommande } from "../actions";

type Prod = { id: string; name: string; priceCents: number; categoryId: string | null; groupes: GroupeOptions[]; tempsDef?: number };
/** Temps d'une formule (1, 2, 3…) dans l'ordre ; vide pour un article ordinaire. */
const tempsDe = (p?: Prod, tg?: Record<string, number>) => [...new Set((p?.groupes ?? []).map((g) => tempsGroupe(g, tg)).filter((t): t is number => !!t))].sort((a, b) => a - b);
type L = { productId: string; quantity: number; discountCents: number; note?: string; opts?: string; supp?: number; env?: number; tenv?: number[]; tl?: number; tg?: Record<string, number>; orig?: string };

/** Commande d'une table sur tablette : articles, options, notes, envoi cuisine et bar, transfert, addition. */
export function CommandeTablette({ table, serveur, covers, lignesInit, discountCents, customerId, extra, tables, categories, produits }: {
  table: string; serveur: string; covers: number | null; lignesInit: L[]; discountCents: number; customerId: string | null; extra: Record<string, string>;
  tables: string[]; categories: { id: string; name: string; color: string }[]; produits: Prod[];
}) {
  const router = useRouter();
  const [lines, setLines] = useState<L[]>(lignesInit);
  const [cat, setCat] = useState<string>("");
  const [msg, setMsg] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [noteDe, setNoteDe] = useState<number | null>(null);
  const [paveDe, setPaveDe] = useState<number | null>(null);
  const [toast, setToast] = useState("");
  const [grp, setGrp] = useState<{ p: Prod; i: number; sel: string[][] } | null>(null);
  const [transfert, setTransfert] = useState(false);
  const [sep, setSep] = useState(false);
  const fusionnees = [...new Set(lines.map((l) => l.orig).filter((o): o is string => !!o && o !== table))];
  const byId = useMemo(() => new Map(produits.map((p) => [p.id, p])), [produits]);
  const visibles = produits.filter((p) => !cat || p.categoryId === cat);
  const total = Math.max(0, lines.reduce((s, l) => s + Math.round(((byId.get(l.productId)?.priceCents ?? 0) + (l.supp ?? 0)) * l.quantity) - (l.discountCents || 0), 0) - discountCents);
  const tdl = (l: L) => tempsDe(byId.get(l.productId), l.tg);
  /** Ce que « Envoyer » part : ordinaires sans temps ou au temps 1, et le premier temps de chaque formule. */
  const neuve = (l: L) => { const t = tdl(l); return t.length ? !(l.tenv ?? []).includes(t[0]) : (l.tl ?? 0) <= 1 && l.quantity > (l.env ?? 0); };
  const nouvelles = lines.filter(neuve).length;
  /** Services suivants (« envoyer le plat ») : un bouton par temps, pour les lignes à la carte comme pour les formules. */
  const services = [1, 2, 3, 4].filter((t) => t >= 2).map((t) => {
    const n = lines.filter((l) => { const tp = tdl(l); return tp.length ? tp.slice(1).includes(t) && !(l.tenv ?? []).includes(t) : l.tl === t && l.quantity > (l.env ?? 0); }).length;
    return { t, nom: nomTemps(t), n };
  }).filter((x) => x.n > 0);
  const payload = (ls: L[] = lines) => ({ table, covers, lines: ls, discountCents, customerId, extra });

  function ajouter(p: Prod, og?: { opts: string; supp: number }) {
    if (p.groupes.length && !og) { setGrp({ p, i: 0, sel: [] }); return; }
    setLines((ls) => {
      // Même article, mêmes options, pas encore envoyé : on augmente la quantité.
      const k = ls.findIndex((l) => l.productId === p.id && (l.tl ?? 0) === (p.tempsDef ?? 0) && (l.opts ?? "") === (og?.opts ?? "") && !l.note && !(l.env ?? 0) && !(l.tenv ?? []).length);
      if (k >= 0) return ls.map((l, i) => (i === k ? { ...l, quantity: l.quantity + 1 } : l));
      return [...ls, { productId: p.id, quantity: 1, discountCents: 0, ...(p.tempsDef && !tempsDe(p).length ? { tl: p.tempsDef } : {}), ...(og?.opts ? { opts: og.opts } : {}), ...(og?.supp ? { supp: og.supp } : {}) }];
    });
  }
  function validerGroupe(choix: string[]) {
    if (!grp) return;
    const sel = [...grp.sel, choix];
    if (grp.i + 1 < grp.p.groupes.length) { setGrp({ ...grp, i: grp.i + 1, sel }); return; }
    const gs = grp.p.groupes;
    const opts = gs.map((g, k) => (sel[k]?.length ? `${g.nom} : ${sel[k].join(", ")}` : "")).filter(Boolean).join(" · ");
    const supp = gs.reduce((s, g, k) => s + (sel[k] ?? []).reduce((a, c) => a + (g.choix.find((x) => x.nom === c)?.supp ?? 0), 0), 0);
    const p = grp.p;
    setGrp(null);
    ajouter(p, { opts, supp });
  }
  const qte = (i: number, d: number) => setLines((ls) => ls.flatMap((l, k) => {
    if (k !== i) return [l];
    const q = l.quantity + d;
    // Formule déjà en cuisine : on ne la change pas, un exemplaire de plus est une nouvelle ligne.
    if ((l.tenv ?? []).length) return d > 0 ? [l, { ...l, quantity: 1, env: undefined, tenv: undefined, note: undefined }] : [l];
    // Une ligne déjà envoyée ne descend pas sous ce qui est parti en cuisine.
    if (q < (l.env ?? 0) || q <= 0 && (l.env ?? 0) > 0) return [l];
    return q <= 0 ? [] : [{ ...l, quantity: q }];
  }));

  /** Annule la saisie pas encore envoyée : les lignes déjà parties en cuisine ne bougent pas. */
  const annulerNouvelles = () => setLines((ls) => ls.flatMap((l) => ((l.tenv ?? []).length ? [l] : (l.env ?? 0) > 0 ? [{ ...l, quantity: l.env ?? 0 }] : [])));
  /** Change en un geste le temps d'une ligne à la carte : avec la commande → entrée → plat → dessert → temps 4 → avec la commande. */
  const changerTemps = (i: number) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, tl: suivant(l.tl) } : l)));
  /** Même geste sur un groupe de formule pas encore envoyé. */
  const changerTempsGroupe = (i: number, nomGroupe: string, actuel: number) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, tg: { ...(l.tg ?? {}), [nomGroupe]: actuel >= 4 ? 1 : actuel + 1 } } : l)));
  const NOTES = ["Sans oignon", "Allergie", "Bien cuit", "À point", "Urgent", "Sans sauce"];
  async function agir(f: () => Promise<{ ok: boolean; error?: string } | { ok: true; lines: L[]; bons: string[] } | { ok: false; error: string }>, apres: "plan" | "rester") {
    setOccupe(true); setMsg("");
    const r = await f();
    setOccupe(false);
    if (!r.ok) { setMsg("error" in r && r.error ? r.error : "Erreur"); return; }
    if ("lines" in r) { setLines(r.lines); setMsg(""); setToast(r.bons.length ? `Envoyé : ${r.bons.join(" et ")}` : "Rien de nouveau à envoyer"); window.setTimeout(() => setToast(""), 3500); }
    if (apres === "plan") router.push("/app/mobilite"); else router.refresh();
  }
  async function transferer(vers: string) {
    setTransfert(false);
    await enregistrerCommande(payload());
    const r = await transfererTable(table, vers);
    if (!r.ok) { setMsg(r.error); return; }
    router.push(`/app/mobilite/table?code=${encodeURIComponent(vers)}`);
  }

  return (
    <div className="mob mob-cmd">
      <header className="mob-bar">
        <button type="button" className="mob-btn" onClick={() => agir(() => enregistrerCommande(payload()), "plan")} disabled={occupe} title="Garder la commande et revenir au plan"><ChevronLeft size={22} /> Plan</button>
        <div className="mob-titre"><b>Table {table}</b><small><Users size={12} /> {covers ?? "–"} couverts · {serveur}{extra.addition === "demandee" ? " · addition demandée" : ""}</small></div>
        <a className="mob-btn" href={`/app/caisse/salle/addition?table=${encodeURIComponent(table)}`} target="_blank" rel="noreferrer" title="Voir et imprimer l'addition"><Printer size={19} /> Voir l&apos;addition</a>
        <button type="button" className="mob-btn" onClick={() => setTransfert(true)} disabled={occupe}><ArrowLeftRight size={19} /> Transférer</button>
      </header>
      <div className="mob-corps">
        <section className="mob-carte">
          <nav className="mob-cats">
            <button type="button" className={!cat ? "on" : ""} onClick={() => setCat("")}>Tout</button>
            {categories.map((c) => <button key={c.id} type="button" className={cat === c.id ? "on" : ""} style={{ ["--c" as string]: c.color }} onClick={() => setCat(c.id)}><i />{c.name}</button>)}
          </nav>
          <div className="mob-articles">
            {visibles.map((p) => (
              <button key={p.id} type="button" className="mob-art" onClick={() => ajouter(p)}>
                <span>{p.name}</span><b>{euros(p.priceCents)}</b>{p.groupes.length > 0 && <ChefHat size={14} />}
              </button>
            ))}
          </div>
        </section>
        <aside className="mob-panier">
          <div className="mob-lignes">
            {!lines.length && <p className="muted">Touche un article pour l&apos;ajouter.</p>}
            {lines.map((l, i) => {
              const p = byId.get(l.productId);
              const tp = tempsDe(p, l.tg);
              const envoye = tp.length ? tp.every((t) => (l.tenv ?? []).includes(t)) : (l.env ?? 0) >= l.quantity;
              return (
                <div key={i} className={`mob-ligne${envoye ? " envoye" : ""}`}>
                  <div className="mob-ligne-t"><b>{p?.name ?? "Article"}</b><span>{euros(Math.round(((p?.priceCents ?? 0) + (l.supp ?? 0)) * l.quantity))}</span></div>
                  {tp.length > 0 ? (
                    <div className="mob-temps">
                      {(p?.groupes ?? []).filter((g) => tempsGroupe(g, l.tg)).sort((x, y) => (tempsGroupe(x, l.tg) ?? 0) - (tempsGroupe(y, l.tg) ?? 0)).map((g) => {
                        const t = tempsGroupe(g, l.tg) ?? 1; const fait = (l.tenv ?? []).includes(t);
                        return fait ? <span key={g.nom} className="fait">✓ {g.nom}</span> : <button type="button" key={g.nom} className="mob-temps-b" aria-label={`Changer le temps de ${g.nom}`} onClick={() => changerTempsGroupe(i, g.nom, t)}>{g.nom.toLowerCase() === nomTemps(t).toLowerCase() ? g.nom : `${g.nom} · ${nomTemps(t)}`}</button>;
                      })}
                    </div>
                  ) : (l.env ?? 0) === 0 && (
                    <div className="mob-temps"><button type="button" className={`mob-temps-b${l.tl ? " on" : ""}`} aria-label="Changer le temps de service" onClick={() => changerTemps(i)}>{l.tl ? nomTemps(l.tl) : "Avec la commande"}</button></div>
                  )}
                  {l.opts && <small className="mob-opts">{l.opts}</small>}
                  {l.note && <small className="mob-opts">» {l.note}</small>}
                  {noteDe === i && (
                    <div className="mob-notes">
                      {NOTES.map((n) => <button key={n} type="button" className={l.note === n ? "on" : ""} onClick={() => { setLines((ls) => ls.map((x, k) => (k === i ? { ...x, note: x.note === n ? undefined : n } : x))); setNoteDe(null); }}>{n}</button>)}
                      <input className="mob-note" maxLength={120} placeholder="Autre note" defaultValue={l.note && !NOTES.includes(l.note) ? l.note : ""} onBlur={(e) => { const v = e.target.value.trim(); if (v) setLines((ls) => ls.map((x, k) => (k === i ? { ...x, note: v } : x))); }} />
                      <button type="button" className="mob-ferme" onClick={() => setNoteDe(null)}><Check size={18} /> OK</button>
                    </div>
                  )}
                  <div className="mob-ligne-a">
                    <button type="button" onClick={() => qte(i, -1)} aria-label="Moins"><Minus size={18} /></button>
                    <em role="button" tabIndex={0} onClick={() => setPaveDe(i)}>{l.quantity}</em>
                    <button type="button" onClick={() => qte(i, 1)} aria-label="Plus"><Plus size={18} /></button>
                    <button type="button" onClick={() => setNoteDe(noteDe === i ? null : i)} aria-label="Note"><NotebookPen size={17} /></button>
                    <small>{envoye ? "envoyé" : tp.length ? ((l.tenv ?? []).length ? "en cours de service" : "") : (l.env ?? 0) > 0 ? `${l.env} envoyé(s)` : ""}</small>
                  </div>
                </div>
              );
            })}
          </div>
          <footer className="mob-pied">
            {msg && <p className={msg.startsWith("Envoyé") || msg.startsWith("Rien") ? "mob-ok" : "error"}>{msg}</p>}
            <div className="mob-total"><span>Total TTC</span><b>{euros(total)}</b></div>
            {nouvelles > 0 && <button type="button" className="mob-annuler" onClick={annulerNouvelles}><Trash2 size={17} /> Annuler les {nouvelles} nouvelle(s) ligne(s)</button>}
            {services.length > 0 && (
              <div className="mob-services">
                {services.map((x) => <button key={x.t} type="button" className="btn" disabled={occupe} onClick={() => agir(() => envoyerCommande(payload(), x.t), "rester")}><ChefHat size={18} /> Envoyer : {x.nom.toLowerCase()} ({x.n})</button>)}
              </div>
            )}
            <div className="mob-actions">
              <button type="button" className="btn primary" disabled={occupe || !nouvelles} onClick={() => agir(() => envoyerCommande(payload()), "rester")}><Send size={18} /> {occupe ? "Envoi…" : "Envoyer"}{nouvelles ? ` (${nouvelles})` : ""}</button>
              <button type="button" className="btn" disabled={occupe || !lines.length || nouvelles > 0} title={nouvelles ? "Envoie d'abord les nouvelles lignes" : "Demander l'addition : la caisse encaisse"} onClick={() => agir(() => demanderAddition(payload()), "plan")}><Receipt size={18} /> Addition</button>
              <button type="button" className="btn" disabled={occupe || !lines.length || nouvelles > 0} title="Séparer l'addition par convive, en parts égales ou par montants, et éditer les notes" onClick={async () => { const r = await enregistrerCommande(payload()); if (r && "ok" in r && r.ok === false) { setMsg(String((r as { error?: string }).error ?? "Enregistrement impossible")); return; } setSep(true); }}><Users size={18} /> Séparer / notes</button>
              {fusionnees.map((o) => <button key={o} type="button" className="btn" disabled={occupe} onClick={async () => { const r = await separerTables(table, o); if (!r.ok) setMsg(r.error); else router.push("/app/mobilite"); }}><ArrowLeftRight size={18} /> Séparer la table {o}</button>)}
            </div>
          </footer>
        </aside>
      </div>
      {sep && <SeparerAddition table={table} onClose={() => { setSep(false); router.refresh(); }} />}
      {toast && <div className="mob-toast" role="status" aria-live="polite"><Check size={22} /> {toast}</div>}
      {paveDe !== null && lines[paveDe] && <PaveQte titre={`Quantité · ${byId.get(lines[paveDe].productId)?.name ?? ""}`} valeur={lines[paveDe].quantity} onClose={() => setPaveDe(null)} onOk={(n) => { const i = paveDe; setLines((ls) => ls.map((l, k) => (k === i ? { ...l, quantity: Math.max(Math.round(n), l.env ?? 0, 1) } : l))); setPaveDe(null); }} />}
      {grp && <GroupeTablette p={grp.p} i={grp.i} onOk={validerGroupe} onCancel={() => setGrp(null)} />}
      {transfert && (
        <div className="mob-voile" onClick={() => setTransfert(false)}>
          <div className="mob-fenetre" onClick={(e) => e.stopPropagation()}>
            <header><h2>Transférer la table {table} vers…</h2><button type="button" className="mob-btn" onClick={() => setTransfert(false)}><X size={20} /></button></header>
            <div className="mob-couverts">{tables.filter((t) => t !== table).map((t) => <button key={t} type="button" onClick={() => transferer(t)}>{t}</button>)}</div>
            <p className="muted">Une table occupée est fusionnée avec celle-ci.</p>
          </div>
        </div>
      )}
    </div>
  );
}

function GroupeTablette({ p, i, onOk, onCancel }: { p: Prod; i: number; onOk: (c: string[]) => void; onCancel: () => void }) {
  const g = p.groupes[i];
  const [sel, setSel] = useState<string[]>([]);
  const bascule = (n: string) => setSel((s) => (s.includes(n) ? s.filter((x) => x !== n) : g.max === 1 ? [n] : s.length < g.max ? [...s, n] : s));
  const ok = sel.length >= g.min;
  return (
    <div className="mob-voile">
      <div className="mob-fenetre">
        <header><h2>{p.name} · {g.nom}{g.min ? "" : " (facultatif)"}</h2><button type="button" className="mob-btn" onClick={onCancel}><X size={20} /></button></header>
        <div className="mob-choix">
          {g.choix.map((c) => <button key={c.nom} type="button" className={sel.includes(c.nom) ? "on" : ""} onClick={() => bascule(c.nom)}>{c.nom}{c.supp ? ` +${euros(c.supp)}` : ""}</button>)}
        </div>
        <footer><button type="button" className="btn primary" disabled={!ok} onClick={() => onOk(sel)}>{i + 1 < p.groupes.length ? "Suivant" : "Ajouter"}</button></footer>
      </div>
    </div>
  );
}
