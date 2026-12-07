"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, Armchair, ChevronLeft, Printer, Settings, Users, X } from "lucide-react";
import { euros } from "@/lib/money";
import type { Salle } from "@/lib/salle";
import { ouvrirTable, transfererTable } from "../salle-actions";

type Occ = { total: number; covers: number | null; since: string; by: string; n: number };

/** Plan de salle : tables libres (vert) ou occupées (orange, montant, durée), ouverture, transfert et fusion. */
export function SallePlan({ shopName, salles, occupees, isManager }: { shopName: string; salles: Salle[]; occupees: Record<string, Occ>; isManager: boolean }) {
  const router = useRouter();
  const [salle, setSalle] = useState(0);
  const [ouvrir, setOuvrir] = useState<string | null>(null);
  const [mode, setMode] = useState<"" | "transfert">("");
  const [source, setSource] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [now, setNow] = useState(0);
  useEffect(() => { setNow(Date.now()); const t = window.setInterval(() => { setNow(Date.now()); router.refresh(); }, 30000); return () => window.clearInterval(t); }, [router]);
  const S = salles[salle] ?? salles[0];
  const nbOcc = (s: Salle) => s.tables.filter((t) => occupees[t.code]).length;
  const duree = (since: string) => { if (!now) return ""; const m = Math.max(0, Math.round((now - new Date(since).getTime()) / 60000)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`; };

  async function clic(code: string) {
    const o = occupees[code];
    if (mode === "transfert") {
      if (!source) { if (o) { setSource(code); setMsg(`Table ${code} choisie : touche la table d'arrivée (libre = transfert, occupée = fusion).`); } else setMsg("Choisis d'abord une table occupée."); return; }
      if (code === source) { setSource(null); setMsg(""); return; }
      const r = await transfererTable(source, code);
      setMsg(r.ok ? (r.merged ? `Tables ${source} et ${code} fusionnées sur la table ${code}.` : `Table ${source} transférée en ${code}.`) : r.error);
      setSource(null); setMode(""); router.refresh();
      return;
    }
    if (o) router.push(`/app/caisse?table=${encodeURIComponent(code)}`);
    else setOuvrir(code);
  }

  const total = Object.values(occupees).reduce((s, o) => s + o.total, 0);
  return (
    <div className="salle">
      <header className="pos-bar">
        <Link href="/app/caisse" className="pos-bar-btn" title="Retour à la vente"><ChevronLeft size={20} /><span>Vente</span></Link>
        <div className="pos-bar-shop"><b>{shopName}</b><small>Plan de salle</small></div>
        <span className="spacer" />
        <span className="salle-sum">{Object.keys(occupees).length} table(s) occupée(s) · {euros(total)}</span>
        <button type="button" className={`pos-bar-btn ${mode ? "on" : ""}`} onClick={() => { setMode(mode ? "" : "transfert"); setSource(null); setMsg(mode ? "" : "Touche la table à transférer ou à fusionner."); }}><ArrowLeftRight size={20} /><span>{mode ? "Annuler" : "Transférer / fusionner"}</span></button>
        {isManager && <Link href="/app/parametres/salles" className="pos-bar-btn" title="Modifier le plan de salle"><Settings size={20} /><span>Plan</span></Link>}
      </header>
      <div className="salle-tabs" role="tablist">
        {salles.map((s, i) => (
          <button key={s.code} role="tab" aria-selected={i === salle} className={i === salle ? "on" : ""} onClick={() => setSalle(i)}>
            {s.nom} <small>{nbOcc(s)}/{s.tables.length}</small>
          </button>
        ))}
      </div>
      {msg && <p className={`salle-msg ${mode ? "mode" : ""}`}>{msg}</p>}
      <div className="salle-grid">
        {S?.tables.map((t) => {
          const o = occupees[t.code];
          return (
            <button key={t.code} type="button" className={`salle-table ${o ? "occ" : "libre"} ${source === t.code ? "src" : ""} places-${Math.min(t.places, 8)}`} onClick={() => clic(t.code)} aria-label={`Table ${t.code} ${o ? "occupée" : "libre"}`}>
              <span className="st-code">{t.code}</span>
              {o ? (
                <>
                  <span className="st-total">{euros(o.total)}</span>
                  <span className="st-info"><Users size={13} /> {o.covers ?? "—"} · {duree(o.since)}</span>
                </>
              ) : (
                <span className="st-info"><Armchair size={13} /> {t.places} places</span>
              )}
              {o && <Link className="st-add" href={`/app/caisse/salle/addition?table=${encodeURIComponent(t.code)}`} target="_blank" onClick={(e) => e.stopPropagation()} title="Imprimer l'addition" aria-label={`Addition table ${t.code}`}><Printer size={15} /></Link>}
            </button>
          );
        })}
        {!S?.tables.length && <p className="muted">Aucune table dans cette salle.</p>}
      </div>
      <p className="salle-legend"><span className="lg libre" /> Libre <span className="lg occ" /> Occupée · Touche une table libre pour l&apos;ouvrir, une table occupée pour reprendre sa commande.</p>

      {ouvrir && (
        <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && setOuvrir(null)}>
          <form action={ouvrirTable} className="modal salle-open" role="dialog" aria-label={`Ouvrir la table ${ouvrir}`}>
            <div className="modal-head"><h2>Table {ouvrir}</h2><button type="button" className="icon-btn" onClick={() => setOuvrir(null)} aria-label="Fermer"><X size={22} /></button></div>
            <input type="hidden" name="table" value={ouvrir} />
            <p className="muted">Nombre de couverts</p>
            <div className="salle-covers">
              {[1, 2, 3, 4, 5, 6, 7, 8, 10, 12].map((n) => <button key={n} name="covers" value={n} className="btn">{n}</button>)}
            </div>
            <Link className="btn" href={`/app/caisse?table=${encodeURIComponent(ouvrir)}`} style={{ marginTop: ".6rem" }}>Commander sans indiquer les couverts</Link>
          </form>
        </div>
      )}
    </div>
  );
}
