"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, CalendarClock, ChevronLeft, ChefHat, Printer, Users, X } from "lucide-react";
import { euros } from "@/lib/money";
import { toMin, type Reservation, type Salle } from "@/lib/salle";
import { ouvrirTableMobilite } from "./actions";
import { transfererTable } from "../caisse/salle-actions";
import { annulerReservation, arriveeReservation } from "../caisse/reservation-actions";
import { FormReservation } from "../caisse/salle/Reservations";

type Occ = { total: number; covers: number | null; since: string; by: string; addition: boolean; n: number };

/** Plan de salle tactile : grandes tables, couverts en un geste. */
export function PlanTablette({ shopName, serveur, salles, occupees, reservations, clients, dureeResa }: { shopName: string; serveur: string; salles: Salle[]; occupees: Record<string, Occ>; reservations: Reservation[]; clients: { id: string; name: string }[]; dureeResa: number }) {
  const router = useRouter();
  const [salle, setSalle] = useState(0);
  const [ouvrir, setOuvrir] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [mes, setMes] = useState(false);
  const [now, setNow] = useState(0);
  // Transfert et fusion depuis le plan (même logique que la caisse : transfererTable).
  const [transfert, setTransfert] = useState(false);
  const [source, setSource] = useState<string | null>(null);
  const [resas, setResas] = useState(false);
  const [formResa, setFormResa] = useState<{ initial?: Reservation; table?: string } | null>(null);
  useEffect(() => { setNow(Date.now()); const t = window.setInterval(() => { setNow(Date.now()); router.refresh(); }, 15000); return () => window.clearInterval(t); }, [router]);
  const S = salles[salle] ?? salles[0];
  const duree = (since: string) => { if (!now) return ""; const m = Math.max(0, Math.round((now - new Date(since).getTime()) / 60000)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`; };

  const jourJ = now ? new Date(now).toLocaleDateString("sv-SE") : "";
  const duJour = reservations.filter((r) => r.day === jourJ).sort((a, b) => toMin(a.heure) - toMin(b.heure));
  const prochaine = (code: string) => duJour.find((r) => r.table === code);
  async function traiter(p: Promise<{ ok: boolean; error?: string; table?: string }>) { const r = await p; if (!r.ok) { setMsg(r.error ?? "Erreur"); return; } if (r.table) router.push(`/app/mobilite/table?code=${encodeURIComponent(r.table)}`); else router.refresh(); }
  async function toucher(code: string) {
    const o = occupees[code];
    if (transfert) {
      if (!source) { if (o) { setSource(code); setMsg(`Table ${code} choisie : touche la table d'arrivée (libre = transfert, occupée = fusion).`); } else setMsg("Choisis d'abord une table occupée."); return; }
      if (code === source) { setSource(null); setMsg(""); return; }
      const r = await transfererTable(source, code);
      setMsg(r.ok ? (r.merged ? `Tables ${source} et ${code} fusionnées sur la table ${code}.` : `Table ${source} transférée en ${code}.`) : r.error);
      setSource(null); setTransfert(false); router.refresh();
      return;
    }
    if (o) router.push(`/app/mobilite/table?code=${encodeURIComponent(code)}`); else setOuvrir(code);
  }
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
        <button type="button" className={`mob-btn${transfert ? " on" : ""}`} onClick={() => { setTransfert(!transfert); setSource(null); setMsg(transfert ? "" : "Touche la table à transférer ou à fusionner."); }}><ArrowLeftRight size={19} /> Transférer</button>
        <button type="button" className="mob-btn" onClick={() => setResas(true)}><CalendarClock size={19} /> Réservations{duJour.length ? ` (${duJour.length})` : ""}</button>
        <Link href="/app/mobilite/serveur" className="mob-btn"><Users size={19} /> Changer</Link>
        <Link href="/app/mobilite/cuisine" className="mob-btn"><ChefHat size={20} /> Cuisine et bar</Link>
      </header>
      <nav className="mob-salles">
        {salles.map((s, i) => <button key={s.code} type="button" className={i === salle ? "on" : ""} onClick={() => setSalle(i)}>{s.nom} <span>{s.tables.filter((t) => occupees[t.code]).length}/{s.tables.length}</span></button>)}
        <button type="button" className={`mes${mes ? " on" : ""}`} onClick={() => setMes(!mes)} style={{ marginLeft: "auto" }}>Mes tables</button>
      </nav>
      {msg && <p className={transfert ? "mob-mode" : "error"}>{msg}</p>}
      <div className="mob-tables">
        {(S?.tables ?? []).filter((t) => !mes || occupees[t.code]?.by === serveur).map((t) => {
          const o = occupees[t.code];
          return (
            <button key={t.code} type="button" className={`mob-table${o ? " occ" : ""}${o?.addition ? " add" : ""}${source === t.code ? " src" : ""}`} onClick={() => toucher(t.code)}>
              <b>{t.code}</b>
              <span><Users size={14} /> {o ? o.covers ?? "–" : t.places}</span>
              {prochaine(t.code) && <em className="mob-resa">{prochaine(t.code)!.heure} · {prochaine(t.code)!.nom}</em>}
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
    {resas && (
        <div className="mob-voile" onClick={() => setResas(false)}>
          <div className="mob-fenetre mob-resas" onClick={(e) => e.stopPropagation()}>
            <header><h2>Réservations du jour</h2><button type="button" className="mob-btn" onClick={() => { setResas(false); setFormResa({}); }}>Réserver</button><button type="button" className="mob-btn" onClick={() => setResas(false)}><X size={20} /></button></header>
            {duJour.length === 0 && <p className="muted">Aucune réservation aujourd&apos;hui.</p>}
            {duJour.map((r) => (
              <div key={r.id} className="mob-resa-l">
                <b>{r.heure}</b><span>Table {r.table} · {r.nom} · {r.covers} couverts{r.tel ? ` · ${r.tel}` : ""}{r.note ? ` · ${r.note}` : ""}</span>
                <button type="button" className="mob-btn on" onClick={() => traiter(arriveeReservation(r.id))}>Arrivée</button>
                <button type="button" className="mob-btn" onClick={() => { traiter(annulerReservation(r.id)); setResas(false); }}>Annuler</button>
              </div>
            ))}
          </div>
        </div>
      )}
      {formResa && <FormReservation salles={salles} clients={clients} dureeResa={dureeResa} initial={formResa.initial} tableDefaut={formResa.table} jourDefaut={jourJ} fermer={() => setFormResa(null)} fait={() => { setFormResa(null); router.refresh(); }} />}
    </div>
  );
}
