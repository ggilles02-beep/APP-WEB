"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { Printer, X } from "lucide-react";
import { euros, parseEuros } from "@/lib/money";
import { montantsDepuisPourcents, montantsEgaux } from "@/lib/addition-parts";
import { annulerParts, definirParts, lireAddition, type Addition } from "./addition-actions";

type Mode = "convives" | "egal" | "montants" | "pourcents";
const LIB: Record<Mode, string> = { convives: "Par convive", egal: "Parts égales", montants: "Montants", pourcents: "Pourcentages" };
const num = (n: number) => String(n).replace(".", ",");

/** Séparation de l'addition : même écran sur la caisse (qui encaisse chaque part) et sur la tablette (qui prépare les parts et les notes). */
export function SeparerAddition({ table, onClose, onPayer }: { table: string; onClose: () => void; onPayer?: (k: number) => void }) {
  const [a, setA] = useState<Addition | null>(null);
  const [err, setErr] = useState("");
  const [mode, setMode] = useState<Mode>("convives");
  const [n, setN] = useState(2);
  const [poids, setPoids] = useState<number[][]>([]); // [ligne][convive]
  const [partage, setPartage] = useState<boolean[]>([]);
  const [saisies, setSaisies] = useState<string[]>(["", ""]);
  const [busy, start] = useTransition();

  const charger = useCallback(async () => {
    const r = await lireAddition(table);
    if (!r.ok) { setErr(r.error); return; }
    setA(r.a);
    setPoids((p) => (p.length === r.a.net.length ? p : r.a.net.map(() => [])));
    setPartage((p) => (p.length === r.a.net.length ? p : r.a.net.map((l) => !Number.isInteger(l.qty))));
  }, [table]);
  useEffect(() => { void charger(); }, [charger]);

  if (!a) return <div className="modal-bg"><div className="modal sep-win" role="dialog" aria-label="Séparer l'addition"><div className="modal-head"><h2>Séparer l&apos;addition</h2><button className="icon-btn" onClick={onClose} aria-label="Fermer"><X size={22} /></button></div><p className="muted">{err || "Chargement…"}</p></div></div>;

  const T = a.totalCents;
  const nbParts = mode === "convives" || mode === "egal" ? n : saisies.length;
  const apercu: number[] | null = (() => {
    if (mode === "egal") return montantsEgaux(T, n);
    if (mode === "montants") { const m = saisies.slice(0, -1).map(parseEuros); const r = T - m.reduce((s, x) => s + x, 0); return [...m, r]; }
    if (mode === "pourcents") { const p = saisies.slice(0, -1).map((x) => Math.round((Number(x.replace(",", ".")) || 0) * 100)); return montantsDepuisPourcents(T, [...p, 0]); }
    return null;
  })();
  const totauxConvives = Array.from({ length: n }, (_, k) => a.net.reduce((s, l, i) => {
    const w = poids[i] ?? []; const W = w.reduce((x, y) => x + (y || 0), 0);
    return s + (W > 0 && (w[k] || 0) > 0 ? Math.round((l.totalCents * (w[k] || 0)) / W) : 0);
  }, 0));
  const reste = (i: number) => (partage[i] ? ((poids[i] ?? []).some((x) => x > 0) ? 0 : 1) : a.net[i].qty - (poids[i] ?? []).reduce((x, y) => x + (y || 0), 0));

  function clic(i: number, k: number) {
    setPoids((P) => P.map((row, j) => {
      if (j !== i) return row;
      const r = Array.from({ length: n }, (_, c) => row[c] || 0);
      if (partage[i]) r[k] = r[k] ? 0 : 1;
      else r[k] = r.reduce((x, y) => x + y, 0) < a!.net[i].qty ? r[k] + 1 : 0;
      return r;
    }));
  }
  function basculerPartage(i: number) { setPartage((p) => p.map((x, j) => (j === i ? !x : x))); setPoids((P) => P.map((r, j) => (j === i ? [] : r))); }

  function etablir() {
    setErr("");
    start(async () => {
      const r = await definirParts(table, mode === "convives"
        ? { mode, poids: Array.from({ length: n }, (_, k) => a!.net.map((_l, i) => poids[i]?.[k] || 0)), partage }
        : mode === "egal" ? { mode, n }
        : mode === "montants" ? { mode, montants: apercu! }
        : { mode, pourcents: [...saisies.slice(0, -1), "0"].map((x) => Math.round((Number(x.replace(",", ".")) || 0) * 100)) });
      if (!r.ok) { setErr(r.error); return; }
      await charger();
    });
  }
  const note = (k: number | "tout") => window.open(`/app/caisse/salle/addition?table=${encodeURIComponent(table)}${k === "tout" ? "&parts=1" : `&part=${k}`}`, "_blank");
  const plan = a.plan;

  return (
    <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal sep-win" role="dialog" aria-modal="true" aria-label="Séparer l'addition">
        <div className="modal-head"><h2>Séparer l&apos;addition · table {table}</h2><button className="icon-btn" onClick={onClose} aria-label="Fermer"><X size={22} /></button></div>
        <div className="sep-total"><b>Total {euros(T)}</b>{plan && <span> · reste à régler {euros(a.reste)}</span>}</div>
        {err && <div className="alert alert-error">{err}</div>}
        {plan ? (
          <>
            <div className="sep-parts">
              {plan.parts.map((p, k) => (
                <div key={k} className={`sep-part${p.saleId ? " ok" : ""}`}>
                  <b>Part {k + 1}</b><span className="sep-amt">{euros(p.amountCents)}</span>
                  <span className="sep-det">{p.lines.map((l) => `${num(l.qty)} × ${l.name}`).join(", ")}</span>
                  {p.saleId ? <span className="sep-etat">Réglée · ticket N° {p.saleNumber}</span> : onPayer ? <button className="btn btn-primary" onClick={() => onPayer(k)}>Encaisser</button> : <span className="sep-etat muted">À encaisser en caisse</span>}
                  <button className="btn" onClick={() => note(k)} title="Éditer la note de cette part"><Printer size={16} /> Note</button>
                </div>
              ))}
            </div>
            <div className="sep-actions">
              <button className="btn" onClick={() => note("tout")}><Printer size={16} /> Toutes les notes</button>
              {!plan.parts.some((p) => p.saleId) && <button className="btn" disabled={busy} onClick={() => start(async () => { const r = await annulerParts(table); if (!r.ok) setErr(r.error); else await charger(); })}>Refaire les parts</button>}
              <span className="spacer" />
              <button className="btn" onClick={onClose}>Fermer</button>
            </div>
          </>
        ) : (
          <>
            <div className="sep-onglets">{(Object.keys(LIB) as Mode[]).map((m) => <button key={m} type="button" className={mode === m ? "on" : ""} onClick={() => { setMode(m); setErr(""); if (m === "montants" || m === "pourcents") setSaisies(["", ""]); }}>{LIB[m]}</button>)}</div>
            {(mode === "convives" || mode === "egal") && (
              <div className="sep-n">{mode === "convives" ? "Convives" : "Parts"} <button className="btn" onClick={() => setN(Math.max(2, n - 1))}>−</button><b>{n}</b><button className="btn" onClick={() => setN(Math.min(mode === "convives" ? 8 : 12, n + 1))}>+</button></div>
            )}
            {mode === "convives" && (
              <div className="sep-grille" style={{ gridTemplateColumns: `minmax(120px,1fr) repeat(${n}, 46px) 64px` }}>
                <span className="sep-h">Article</span>{Array.from({ length: n }, (_, k) => <span key={k} className="sep-h c">C{k + 1}</span>)}<span className="sep-h c">Partagée</span>
                {a.net.map((l, i) => (
                  <div key={i} className="sep-ligne">
                    <span className="sep-nom">{num(l.qty)} × {l.name}{reste(i) !== 0 && <small className="sep-reste"> · {partage[i] ? "à partager" : `reste ${num(reste(i))}`}</small>}</span>
                    {Array.from({ length: n }, (_, k) => <button key={k} type="button" className={`sep-cell${(poids[i]?.[k] || 0) > 0 ? " on" : ""}`} onClick={() => clic(i, k)}>{(poids[i]?.[k] || 0) > 0 ? (partage[i] ? "✓" : poids[i][k]) : ""}</button>)}
                    <label className="sep-c"><input type="checkbox" checked={partage[i] ?? false} disabled={!Number.isInteger(l.qty)} onChange={() => basculerPartage(i)} /></label>
                  </div>
                ))}
                <span className="sep-h">Total</span>{totauxConvives.map((t, k) => <b key={k} className="sep-tot">{euros(t)}</b>)}<span />
              </div>
            )}
            {mode === "egal" && <div className="sep-liste">{apercu!.map((m, k) => <div key={k} className="sep-part"><b>Part {k + 1}</b><span className="sep-amt">{euros(m)}</span>{k === n - 1 && m !== apercu![0] && <span className="muted"> (centime d&apos;écart)</span>}</div>)}</div>}
            {(mode === "montants" || mode === "pourcents") && (
              <div className="sep-liste">
                {saisies.map((v, k) => (
                  <div key={k} className="sep-part">
                    <b>Part {k + 1}</b>
                    {k < saisies.length - 1
                      ? <input className="sep-in" inputMode="decimal" value={v} placeholder={mode === "montants" ? "€" : "%"} onChange={(e) => setSaisies((s) => s.map((x, j) => (j === k ? e.target.value : x)))} />
                      : <span className="muted">reste</span>}
                    <span className="sep-amt">{euros(apercu![k] ?? 0)}</span>
                    {mode === "pourcents" && <span className="muted">{(((apercu![k] ?? 0) * 100) / (T || 1)).toFixed(1).replace(".", ",")} %</span>}
                  </div>
                ))}
                <div className="sep-actions"><button className="btn" onClick={() => setSaisies((s) => (s.length < 12 ? [...s, ""] : s))}>+ Part</button><button className="btn" disabled={saisies.length <= 2} onClick={() => setSaisies((s) => s.slice(0, -1))}>− Part</button></div>
              </div>
            )}
            <div className="sep-actions"><span className="muted">{nbParts} parts · un ticket par part, règlement et pourboire propres à chaque part</span><span className="spacer" /><button className="btn" onClick={onClose}>Annuler</button><button className="btn btn-primary" disabled={busy} onClick={etablir}>Établir les parts</button></div>
          </>
        )}
      </div>
    </div>
  );
}
