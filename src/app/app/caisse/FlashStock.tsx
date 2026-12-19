"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { flashStock, type FlashGroupe } from "./flash-actions";

/** Fenêtre « Flash stock » de la caisse : on scanne ou on saisit un code, le stock s'affiche, on peut scanner le suivant sans quitter le ticket. */
export default function FlashStock({ onClose }: { onClose: () => void }) {
  const [code, setCode] = useState("");
  const [groupes, setGroupes] = useState<FlashGroupe[]>([]);
  const [err, setErr] = useState("");
  const [vu, setVu] = useState("");
  const [attente, setAttente] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  const chercher = async (e: React.FormEvent) => {
    e.preventDefault();
    const c = code.trim();
    if (!c || attente) return;
    setAttente(true);
    const r = await flashStock(c);
    setAttente(false);
    setVu(c);
    if (r.ok) { setGroupes(r.groupes); setErr(""); } else { setGroupes([]); setErr(r.error); }
    setCode("");
    ref.current?.focus();
  };
  return (
    <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal flash-stock" role="dialog" aria-modal="true" aria-label="Flash stock">
        <div className="modal-head"><h2>Flash stock</h2><button className="icon-btn" onClick={onClose} aria-label="Fermer"><X size={22} /></button></div>
        <form onSubmit={chercher} className="flash-saisie">
          <input ref={ref} value={code} onChange={(e) => setCode(e.target.value)} placeholder="Scanner ou saisir un code article" autoComplete="off" inputMode="text" aria-label="Code article" />
          <button className="btn btn-primary" disabled={attente}>Voir le stock</button>
        </form>
        {err && <p className="error" style={{ margin: ".5rem 0 0" }}>{err}</p>}
        {!err && !groupes.length && <p className="muted" style={{ margin: ".5rem 0 0" }}>Le stock s&apos;affiche ici après le scan.</p>}
        {groupes.length > 0 && (
          <div className="flash-liste">
            {groupes.map((g, k) => (
              <div key={k} className="flash-groupe">
                {g.titre && <div className="flash-tete"><b>{g.titre}</b><span className="muted">{g.code}</span></div>}
                <div className="flash-grille">
                  <table className="list flash-table">
                    <thead>
                      <tr>
                        <th className="flash-col1">{g.titre ? "Code" : "Article"}</th>
                        {g.dimNoms.map((n) => <th key={n}>{n}</th>)}
                        {g.cols.map((c) => <th key={c} className="num">{c}</th>)}
                        {g.cols.length > 1 && <th className="num">Total</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {g.lignes.map((l) => (
                        <tr key={l.id} className={l.mis ? "flash-mis" : undefined}>
                          <td className="flash-col1">{g.titre ? l.code : <>{l.nom}<small className="muted"> · {l.code}</small></>}</td>
                          {l.dims.map((v, i) => <td key={i}>{v}</td>)}
                          {l.qty.map((q, i) => <td key={i} className="num" style={q !== null && q <= 0 ? { color: "#b91c1c" } : undefined}>{q === null ? "—" : q.toLocaleString("fr-FR")}</td>)}
                          {g.cols.length > 1 && <td className="num"><b>{l.total.toLocaleString("fr-FR")}</b></td>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
