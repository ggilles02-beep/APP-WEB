"use client";
import { FUSEAU } from "@/lib/fuseau";

import { FUSEAU } from "@/lib/fuseau";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronLeft, Printer } from "lucide-react";
import type { BonLigne } from "@/db/schema";
import { avancerBon } from "../actions";

type Bon = { id: string; table: string; lines: BonLigne[]; by: string; at: string; status: string };

/** Écran cuisine ou bar : les bons arrivent des tablettes ; Prêt puis Servi. Se rafraîchit seul. */
export function EcranCuisine({ poste, bons }: { poste: "Cuisine" | "Bar"; bons: Bon[] }) {
  const router = useRouter();
  const [now, setNow] = useState(0);
  useEffect(() => { setNow(Date.now()); const t = window.setInterval(() => { setNow(Date.now()); router.refresh(); }, 8000); return () => window.clearInterval(t); }, [router]);
  // Nouveau bon : bip court et clignotement ; la première lecture ne sonne pas.
  const connus = useRef<Set<string> | null>(null);
  const [neufs, setNeufs] = useState<string[]>([]);
  useEffect(() => {
    const ids = new Set(bons.map((b) => b.id));
    if (connus.current) {
      const nouveaux = bons.filter((b) => !connus.current!.has(b.id)).map((b) => b.id);
      if (nouveaux.length) {
        setNeufs(nouveaux); window.setTimeout(() => setNeufs([]), 6000);
        try { const a = new AudioContext(); const o = a.createOscillator(); o.frequency.value = 880; o.connect(a.destination); o.start(); o.stop(a.currentTime + 0.25); } catch {}
      }
    }
    connus.current = ids;
  }, [bons]);
  const attente = (at: string) => (now ? Math.max(0, Math.round((now - new Date(at).getTime()) / 60000)) : 0);
  const hh = (at: string) => new Date(at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: FUSEAU });
  return (
    <div className="mob">
      <header className="mob-bar no-print">
        <Link href="/app/mobilite" className="mob-btn"><ChevronLeft size={22} /> Plan</Link>
        <div className="mob-titre"><b>{poste}</b><small>{bons.filter((b) => b.status === "nouveau").length} bon(s) à préparer</small></div>
        <nav className="mob-salles" style={{ margin: 0 }}>
          <Link href="/app/mobilite/cuisine" className={poste === "Cuisine" ? "on" : ""}>Cuisine</Link>
          <Link href="/app/mobilite/cuisine?poste=Bar" className={poste === "Bar" ? "on" : ""}>Bar</Link>
        </nav>
        <button type="button" className="mob-btn" onClick={() => window.print()}><Printer size={19} /> Imprimer</button>
      </header>
      <div className="mob-bons">
        {!bons.length && <p className="muted">Aucun bon en attente.</p>}
        {bons.map((b) => (
          <article key={b.id} className={`mob-bon${b.status === "pret" ? " pret" : ""}${attente(b.at) >= 15 && b.status === "nouveau" ? " retard" : ""}${neufs.includes(b.id) ? " neuf" : ""}`}>
            <header><b>Table {b.table}</b><span>{hh(b.at)} · {attente(b.at)} min{attente(b.at) >= 15 && b.status === "nouveau" ? " · en retard" : ""}</span></header>
            <ul>{b.lines.map((l, i) => <li key={i}>{l.temps && <em className="mob-temps-badge">{l.temps}</em>}<b>{l.quantity} ×</b> {l.label}{l.opts && <small>{l.opts}</small>}{l.note && <small>» {l.note}</small>}</li>)}</ul>
            <footer className="no-print">
              <small>{b.by}</small>
              {b.status === "nouveau" ? <button type="button" className="btn primary" onClick={async () => { await avancerBon(b.id, "pret"); router.refresh(); }}><Check size={17} /> Prêt</button>
                : <button type="button" className="btn" onClick={async () => { await avancerBon(b.id, "servi"); router.refresh(); }}>Servi</button>}
            </footer>
          </article>
        ))}
      </div>
    </div>
  );
}
