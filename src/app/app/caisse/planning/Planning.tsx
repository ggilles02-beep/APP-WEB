"use client";
import { FUSEAU } from "@/lib/fuseau";

import { FUSEAU } from "@/lib/fuseau";
import Link from "next/link";
import { useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Plus, Wallet, X } from "lucide-react";
import { euros } from "@/lib/money";
import { RDV_STATUTS, toHHMM, toMin } from "@/lib/salle";
import { saveRdv, statutRdv } from "../salle-actions";

type Rdv = { id: string; day: string; start: string; duration: number; prestataire: string; customerId: string | null; customerName: string; productId: string | null; prestation: string; status: string; note: string };
type Presta = { id: string; name: string; price: number; duree: number };
type Edit = Partial<Rdv> & { day: string; start: string };

const JOURS = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."];
const fmtJour = (d: string, long = false) => new Date(d + "T12:00:00Z").toLocaleDateString("fr-FR", { timeZone: "UTC", weekday: long ? "long" : "short", day: "numeric", month: long ? "long" : "short" });
const shift = (d: string, n: number) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

/** Planning : agenda du jour (une colonne par prestataire) ou de la semaine ; un rendez-vous s'encaisse en un clic. */
export function Planning(props: {
  shopName: string; jour: string; vue: "jour" | "semaine"; week: string[]; conf: { debut: string; fin: string; pas: number }; filtre: string; ok: boolean; err: string; me: string;
  prestataires: string[]; prestations: Presta[]; customers: { id: string; name: string; phone: string | null }[]; rdvs: Rdv[];
}) {
  const { conf, jour, vue } = props;
  const [edit, setEdit] = useState<Edit | null>(null);
  const [presta, setPresta] = useState("");
  const [duree, setDuree] = useState(30);
  const cols = props.prestataires.length ? props.prestataires : [""];
  const d0 = toMin(conf.debut), d1 = toMin(conf.fin);
  const slots = Array.from({ length: Math.max(1, Math.ceil((d1 - d0) / conf.pas)) }, (_, i) => d0 + i * conf.pas);
  const H = 44; // hauteur d'un créneau
  const url = (j: string, v = vue, p = props.filtre) => `/app/caisse/planning?jour=${j}&vue=${v}${p ? `&p=${encodeURIComponent(p)}` : ""}`;
  const open = (e: Edit) => {
    setEdit(e);
    const pr = props.prestations.find((x) => x.id === e.productId);
    setPresta(e.productId ?? "");
    setDuree(e.duration ?? pr?.duree ?? conf.pas);
  };
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: FUSEAU });
  const block = (r: Rdv) => {
    const st = RDV_STATUTS[r.status] ?? RDV_STATUTS.prevu;
    return (
      <button key={r.id} type="button" className={`pl-rdv st-${r.status}`} style={{ background: st.bg, color: st.color, top: ((toMin(r.start) - d0) / conf.pas) * H, height: Math.max(H - 4, (r.duration / conf.pas) * H - 4) }} onClick={() => open(r)} aria-label={`Rendez-vous ${r.start} ${r.customerName}`}>
        <b>{r.start} · {r.customerName || "Client"}</b>
        <span>{r.prestation}</span>
        <small>{st.label}</small>
      </button>
    );
  };

  return (
    <div className="planning">
      <header className="pos-bar">
        <Link href="/app/caisse" className="pos-bar-btn" title="Retour à la vente"><ChevronLeft size={20} /><span>Vente</span></Link>
        <div className="pos-bar-shop"><b>{props.shopName}</b><small>Planning</small></div>
        <span className="spacer" />
        <button type="button" className="pos-bar-btn" onClick={() => open({ day: jour, start: toHHMM(d0), prestataire: props.filtre || (props.prestataires.includes(props.me) ? props.me : props.prestataires[0] ?? "") })}><Plus size={20} /><span>Rendez-vous</span></button>
      </header>
      <div className="pl-nav">
        <Link className="btn btn-sm" href={url(shift(jour, vue === "semaine" ? -7 : -1))} aria-label="Précédent"><ChevronLeft size={16} /></Link>
        <Link className="btn btn-sm" href={url(today)}>Aujourd&apos;hui</Link>
        <Link className="btn btn-sm" href={url(shift(jour, vue === "semaine" ? 7 : 1))} aria-label="Suivant"><ChevronRight size={16} /></Link>
        <h2>{vue === "semaine" ? `Semaine du ${fmtJour(props.week[0])} au ${fmtJour(props.week[6])}` : fmtJour(jour, true)}</h2>
        <span className="spacer" />
        <input type="date" value={jour} onChange={(e) => e.target.value && (window.location.href = url(e.target.value))} aria-label="Aller au jour" />
        <div className="pl-vue">
          <Link className={vue === "jour" ? "on" : ""} href={url(jour, "jour")}>Jour</Link>
          <Link className={vue === "semaine" ? "on" : ""} href={url(jour, "semaine")}>Semaine</Link>
        </div>
        {vue === "semaine" && (
          <select value={props.filtre} onChange={(e) => (window.location.href = url(jour, "semaine", e.target.value))} aria-label="Prestataire">
            <option value="">Tous les prestataires</option>
            {props.prestataires.map((p) => <option key={p}>{p}</option>)}
          </select>
        )}
      </div>
      {props.ok && <p className="ok" style={{ margin: ".5rem 1rem 0" }}>✅ Rendez-vous enregistré</p>}
      {props.err && <p className="error" style={{ margin: ".5rem 1rem 0" }}>Heure incorrecte ou en dehors de la journée.</p>}

      <div className="pl-scroll">
        <div className="pl-grid" style={{ gridTemplateColumns: `64px repeat(${vue === "semaine" ? 7 : cols.length}, minmax(150px, 1fr))` }}>
          <div className="pl-head" />
          {vue === "semaine"
            ? props.week.map((d, i) => <Link key={d} className={`pl-head ${d === today ? "today" : ""}`} href={url(d, "jour")}>{JOURS[i]} {Number(d.slice(8))}</Link>)
            : cols.map((c) => <div key={c} className="pl-head">{c || "Sans prestataire"}</div>)}
          <div className="pl-times">{slots.map((m) => <div key={m} style={{ height: H }}>{m % 60 === 0 || conf.pas >= 60 ? toHHMM(m) : ""}</div>)}</div>
          {(vue === "semaine" ? props.week : cols).map((c) => {
            const list = props.rdvs.filter((r) => (vue === "semaine" ? r.day === c && (!props.filtre || r.prestataire === props.filtre) : r.day === jour && (r.prestataire === c || (!c && !props.prestataires.includes(r.prestataire)))) && r.status !== "annule");
            return (
              <div key={c} className="pl-col" style={{ height: slots.length * H }}>
                {slots.map((m) => (
                  <button key={m} type="button" className="pl-slot" style={{ height: H }} aria-label={`Nouveau rendez-vous ${toHHMM(m)}`}
                    onClick={() => open({ day: vue === "semaine" ? c : jour, start: toHHMM(m), prestataire: vue === "semaine" ? props.filtre || props.prestataires[0] || "" : c })} />
                ))}
                {list.map(block)}
              </div>
            );
          })}
        </div>
      </div>

      {edit && (
        <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && setEdit(null)}>
          <div className="modal pl-modal" role="dialog" aria-label="Rendez-vous">
            <div className="modal-head"><h2>{edit.id ? "Rendez-vous" : "Nouveau rendez-vous"}</h2><button type="button" className="icon-btn" onClick={() => setEdit(null)} aria-label="Fermer"><X size={22} /></button></div>
            {edit.id && edit.status && <p><span className="badge" style={{ background: RDV_STATUTS[edit.status]?.bg, color: RDV_STATUTS[edit.status]?.color }}>{RDV_STATUTS[edit.status]?.label}</span></p>}
            <form action={saveRdv} className="pl-form">
              <input type="hidden" name="id" value={edit.id ?? ""} />
              <input type="hidden" name="vue" value={vue} />
              <div className="grid3">
                <div className="field"><label htmlFor="pl-day"><CalendarDays size={14} /> Jour</label><input id="pl-day" name="day" type="date" defaultValue={edit.day} required /></div>
                <div className="field"><label htmlFor="pl-start">Heure</label><input id="pl-start" name="start" type="time" step={300} defaultValue={edit.start} required /></div>
                <div className="field"><label htmlFor="pl-dur">Durée (min)</label><input id="pl-dur" name="duration" type="number" min={5} step={5} value={duree} onChange={(e) => setDuree(Number(e.target.value))} /></div>
              </div>
              <div className="grid2">
                <div className="field">
                  <label htmlFor="pl-presta">Prestation</label>
                  <select id="pl-presta" name="productId" value={presta} onChange={(e) => { setPresta(e.target.value); const p = props.prestations.find((x) => x.id === e.target.value); if (p?.duree) setDuree(p.duree); }}>
                    <option value="">— Choisir —</option>
                    {props.prestations.map((p) => <option key={p.id} value={p.id}>{p.name} · {euros(p.price)}{p.duree ? ` · ${p.duree} min` : ""}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="pl-prest">Prestataire</label>
                  <select id="pl-prest" name="prestataire" defaultValue={edit.prestataire ?? ""}>
                    <option value="">— Aucun —</option>
                    {props.prestataires.map((p) => <option key={p}>{p}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid2">
                {props.customers.length > 0 && (
                  <div className="field">
                    <label htmlFor="pl-cust">Client (fichier)</label>
                    <select id="pl-cust" name="customerId" defaultValue={edit.customerId ?? ""}>
                      <option value="">— Client non enregistré —</option>
                      {props.customers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.phone ? ` · ${c.phone}` : ""}</option>)}
                    </select>
                  </div>
                )}
                <div className="field"><label htmlFor="pl-name">Nom du client</label><input id="pl-name" name="customerName" defaultValue={edit.customerId ? "" : edit.customerName ?? ""} placeholder="Si le client n'est pas dans le fichier" /></div>
              </div>
              <div className="field"><label htmlFor="pl-note">Note</label><input id="pl-note" name="note" defaultValue={edit.note ?? ""} /></div>
              <div className="row"><button className="btn btn-primary">{edit.id ? "Enregistrer" : "Créer le rendez-vous"}</button></div>
            </form>
            {edit.id && edit.status !== "termine" && (
              <div className="pl-actions">
                <Link className="btn btn-primary" href={`/app/caisse?rdv=${edit.id}`}><Wallet size={17} /> Encaisser</Link>
                {(["arrive", "absent", "prevu"] as const).filter((x) => x !== edit.status).map((x) => (
                  <form key={x} action={statutRdv}><input type="hidden" name="id" value={edit.id} /><input type="hidden" name="vue" value={vue} /><input type="hidden" name="statut" value={x} /><button className="btn">{x === "arrive" ? "Client arrivé" : x === "absent" ? "Absent" : "Remettre à prévu"}</button></form>
                ))}
                <form action={statutRdv}><input type="hidden" name="id" value={edit.id} /><input type="hidden" name="vue" value={vue} /><input type="hidden" name="statut" value="annule" /><button className="btn btn-danger">Annuler le rendez-vous</button></form>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
