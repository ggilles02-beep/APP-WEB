"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChefHat, Users, X } from "lucide-react";
import { euros } from "@/lib/money";
import type { Salle } from "@/lib/salle";
import { ouvrirTableMobilite } from "./actions";

type Occ = { total: number; covers: number | null; since: string; by: string; addition: boolean; n: number };

/** Plan de salle tactile : grandes tables, couverts en un geste. */
export function PlanTablette({ shopName, serveur, salles, occupees }: { shopName: string; serveur: string; salles: Salle[]; occupees: Record<string, Occ> }) {
  const router = useRouter();
  const [salle, setSalle] = useState(0);
  const [ouvrir, setOuvrir] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [mes, setMes] = useState(false);
  const [now, setNow] = useState(0);
  useEffect(() => { setNow(Date.now()); const t = window.setInterval(() => { setNow(Date.now()); router.refresh(); }, 15000); return () => window.clearInterval(t); }, [router]);
  const S = salles[salle] ?? salles[0];
  const duree = (since: string) => { if (!now) return ""; const m = Math.max(0, Math.round((now - new Date(since).getTime()) / 60000)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`; };

  async function couverts(n: number) {
    if (!ouvrir) return;
    const r = await ouvrirTableMobilite(ouvrir, n);
    if (!r.ok) { setMsg(r.error ?? "Erreur"); return; }
    router.push(`/app/mobilite/table?code=${encodeURIComponent(ouvrir)}`);
  }

  return (
    <div className="mob">
      <header className="mob-bar">
        <Link href="/app" className="mob-btn" title="Retour"><ChevronLeft size={22} /></Link>
        <div className="mob-titre"><b>{shopName}</b><small>Mobilité · {serveur}</small></div>
        <Link href="/app/mobilite/serveur" className="mob-btn"><Users size={19} /> Changer</Link>
        <Link href="/app/mobilite/cuisine" className="mob-btn"><ChefHat size={20} /> Cuisine et bar</Link>
      </header>
      <nav className="mob-salles">
        {salles.map((s, i) => <button key={s.code} type="button" className={i === salle ? "on" : ""} onClick={() => setSalle(i)}>{s.nom} <span>{s.tables.filter((t) => occupees[t.code]).length}/{s.tables.length}</span></button>)}
        <button type="button" className={`mes${mes ? " on" : ""}`} onClick={() => setMes(!mes)} style={{ marginLeft: "auto" }}>Mes tables</button>
      </nav>
      {msg && <p className="error">{msg}</p>}
      <div className="mob-tables">
        {(S?.tables ?? []).filter((t) => !mes || occupees[t.code]?.by === serveur).map((t) => {
          const o = occupees[t.code];
          return (
            <button key={t.code} type="button" className={`mob-table${o ? " occ" : ""}${o?.addition ? " add" : ""}`} onClick={() => (o ? router.push(`/app/mobilite/table?code=${encodeURIComponent(t.code)}`) : setOuvrir(t.code))}>
              <b>{t.code}</b>
              <span><Users size={14} /> {o ? o.covers ?? "–" : t.places}</span>
              {o ? <><strong>{euros(o.total)}</strong><small>{o.addition ? "Addition demandée" : `${o.n} art. · ${duree(o.since)}`}</small></> : <small>Libre</small>}
            </button>
          );
        })}
      </div>
      {ouvrir && (
        <div className="mob-voile" onClick={() => setOuvrir(null)}>
          <div className="mob-fenetre" onClick={(e) => e.stopPropagation()}>
            <header><h2>Table {ouvrir} · combien de couverts ?</h2><button type="button" className="mob-btn" onClick={() => setOuvrir(null)}><X size={20} /></button></header>
            <div className="mob-couverts">{Array.from({ length: 12 }, (_, i) => i + 1).map((n) => <button key={n} type="button" onClick={() => couverts(n)}>{n}</button>)}</div>
          </div>
        </div>
      )}
    </div>
  );
}
