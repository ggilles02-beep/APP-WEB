"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, Armchair, CalendarClock, ChevronLeft, Printer, Settings, Users, X } from "lucide-react";
import { euros } from "@/lib/money";
import { toMin, type Reservation, type Salle } from "@/lib/salle";
import { ouvrirTable, transfererTable } from "../salle-actions";
import { annulerReservation, arriveeReservation } from "../reservation-actions";
import { FormReservation } from "./Reservations";

type Occ = { total: number; covers: number | null; since: string; by: string; n: number; addition?: boolean };

/** Plan de salle : tables libres (vert) ou occupées (orange, montant, durée), ouverture, transfert et fusion. */
export function SallePlan({ shopName, salles, occupees, isManager, reservations, clients, dureeResa }: { shopName: string; salles: Salle[]; occupees: Record<string, Occ>; isManager: boolean; reservations: Reservation[]; clients: { id: string; name: string }[]; dureeResa: number }) {
  const router = useRouter();
  const [salle, setSalle] = useState(0);
  const [ouvrir, setOuvrir] = useState<string | null>(null);
  const [mode, setMode] = useState<"" | "transfert">("");
  const [source, setSource] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [now, setNow] = useState(0);
  const [resa, setResa] = useState<{ initial?: Reservation; table?: string } | null>(null);
  const [jourListe, setJourListe] = useState("");
  useEffect(() => { setNow(Date.now()); const t = window.setInterval(() => { setNow(Date.now()); router.refresh(); }, 30000); return () => window.clearInterval(t); }, [router]);
  const S = salles[salle] ?? salles[0];
  const nbOcc = (s: Salle) => s.tables.filter((t) => occupees[t.code]).length;
  const duree = (since: string) => { if (!now) return ""; const m = Math.max(0, Math.round((now - new Date(since).getTime()) / 60000)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`; };

  const jourJ = now ? new Date(now).toLocaleDateString("sv-SE") : "";
  const minNow = now ? new Date(now).getHours() * 60 + new Date(now).getMinutes() : 0;
  const duJour = reservations.filter((r) => r.day === jourJ);
  const prochaine = (code: string) => duJour.find((r) => r.table === code);
  // Alerte : bleu (prévue), orange (moins de 30 min), rouge (heure dépassée de plus de 15 min sans arrivée).
  const etat = (r: Reservation) => { if (!now) return "prevue"; const d = toMin(r.heure) - minNow; return d < -15 ? "retard" : d <= 30 ? "proche" : "prevue"; };
  const jourAffiche = jourListe || jourJ;
  const listeJour = reservations.filter((r) => r.day === jourAffiche);
  const traiter = async (p: Promise<{ ok: boolean; error?: string; table?: string }>) => { const r = await p; if (!r.ok) { setMsg(r.error ?? "Erreur"); return; } if (r.table) router.push(`/app/caisse?table=${encodeURIComponent(r.table)}`); else router.refresh(); };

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
        <button type="button" className="pos-bar-btn" onClick={() => setResa({})} title="Réserver une table avec une heure d'arrivée"><CalendarClock size={20} /><span>Réserver</span></button>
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
            <button key={t.code} type="button" className={`salle-table ${o ? "occ" : "libre"}${o?.addition ? " addition" : ""} ${source === t.code ? "src" : ""} places-${Math.min(t.places, 8)}`} onClick={() => clic(t.code)} aria-label={`Table ${t.code} ${o ? "occupée" : "libre"}`}>
              <span className="st-code">{t.code}</span>
              {o ? (
                <>
                  <span className="st-total">{euros(o.total)}</span>
                  <span className="st-info"><Users size={13} /> {o.covers ?? "—"} · {duree(o.since)}</span>
                  {o.addition && <span className="st-info st-add">Addition demandée</span>}
                </>
              ) : (
                <span className="st-info"><Armchair size={13} /> {t.places} places</span>
              )}
              {prochaine(t.code) && <span className={`st-resa ${etat(prochaine(t.code)!)}`} title={`Réservée à ${prochaine(t.code)!.heure} : ${prochaine(t.code)!.nom}, ${prochaine(t.code)!.covers} couverts`}><CalendarClock size={12} /> {prochaine(t.code)!.heure} {prochaine(t.code)!.nom}</span>}
              {o && <Link className="st-add" href={`/app/caisse/salle/addition?table=${encodeURIComponent(t.code)}`} target="_blank" onClick={(e) => e.stopPropagation()} title="Imprimer l'addition" aria-label={`Addition table ${t.code}`}><Printer size={15} /></Link>}
            </button>
          );
        })}
        {!S?.tables.length && <p className="muted">Aucune table dans cette salle.</p>}
      </div>
      <p className="salle-legend"><span className="lg libre" /> Libre <span className="lg occ" /> Occupée · Touche une table libre pour l&apos;ouvrir, une table occupée pour reprendre sa commande.</p>

      <section className="salle-resas" aria-label="Réservations">
        <div className="row" style={{ alignItems: "center", gap: ".6rem" }}>
          <h2 style={{ margin: 0 }}>Réservations</h2>
          <input type="date" value={jourAffiche} onChange={(e) => setJourListe(e.target.value)} aria-label="Jour des réservations" />
          <span className="muted">{listeJour.length} réservation(s)</span>
        </div>
        {listeJour.length > 0 ? (
          <table className="list an-liste">
            <thead><tr><th>Heure</th><th>Table</th><th>Nom</th><th className="num">Couverts</th><th>Téléphone</th><th>Note</th><th /></tr></thead>
            <tbody>{listeJour.map((r) => (
              <tr key={r.id} className={r.day === jourJ ? `resa-ligne ${etat(r)}` : ""}>
                <td><b>{r.heure}</b></td><td>{r.table}</td><td>{r.nom}</td><td className="num">{r.covers}</td><td>{r.tel || "—"}</td><td>{r.note || "—"}</td>
                <td className="num"><button type="button" className="btn btn-sm btn-primary" disabled={r.day !== jourJ} onClick={() => traiter(arriveeReservation(r.id))}>Arrivée</button> <button type="button" className="btn btn-sm" onClick={() => setResa({ initial: r })}>Modifier</button> <button type="button" className="btn btn-sm" onClick={() => traiter(annulerReservation(r.id))}>Annuler</button></td>
              </tr>
            ))}</tbody>
          </table>
        ) : <p className="muted" style={{ margin: ".3rem 0" }}>Aucune réservation ce jour.</p>}
      </section>
      {resa && <FormReservation salles={salles} clients={clients} dureeResa={dureeResa} initial={resa.initial} tableDefaut={resa.table} jourDefaut={jourAffiche} fermer={() => setResa(null)} fait={() => { setResa(null); router.refresh(); }} />}

      {ouvrir && (
        <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && setOuvrir(null)}>
          <form action={ouvrirTable} className="modal salle-open" role="dialog" aria-label={`Ouvrir la table ${ouvrir}`}>
            <div className="modal-head"><h2>Table {ouvrir}</h2><button type="button" className="icon-btn" onClick={() => setOuvrir(null)} aria-label="Fermer"><X size={22} /></button></div>
            <input type="hidden" name="table" value={ouvrir} />
            {duJour.filter((r) => r.table === ouvrir).map((r) => (
              <div key={r.id} className={`resa-carte ${etat(r)}`}>
                <b>{r.heure}</b> {r.nom} · {r.covers} couverts{r.tel ? ` · ${r.tel}` : ""}{r.note ? ` · ${r.note}` : ""}
                <span className="spacer" />
                <button type="button" className="btn btn-sm btn-primary" onClick={() => traiter(arriveeReservation(r.id))}>Arrivée</button>
                <button type="button" className="btn btn-sm" onClick={() => { setOuvrir(null); setResa({ initial: r }); }}>Modifier</button>
                <button type="button" className="btn btn-sm" onClick={() => { traiter(annulerReservation(r.id)); setOuvrir(null); }}>Annuler</button>
              </div>
            ))}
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
