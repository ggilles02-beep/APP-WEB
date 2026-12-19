"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ChevronLeft, Minus, Plus, Search, UserRound } from "lucide-react";
import { euros } from "@/lib/money";
import { PaveQte } from "./PaveQte";
import { creerPieceTablette, ficheClient, type FicheClient } from "./commercial-actions";

type Prod = { id: string; name: string; sku: string | null; priceCents: number; categoryId: string | null; stock: number | null };
type Client = { id: string; name: string; code: string; phone: string };
type L = { productId: string; qty: number; remisePct: number };

/** Prise de commande ou de devis chez le client : client, fiche (encours, dernières pièces), catalogue, remises dans le plafond du profil. */
export function CommandeCommercial({ shopName, commercial, remiseMax, natures, categories, produits, clients }: {
  shopName: string; commercial: string; remiseMax: number; natures: ("devis" | "commande")[];
  categories: { id: string; name: string; color: string }[]; produits: Prod[]; clients: Client[];
}) {
  const [client, setClient] = useState<Client | null>(null);
  const [fiche, setFiche] = useState<FicheClient | null>(null);
  const [rech, setRech] = useState("");
  const [cat, setCat] = useState("");
  const [q, setQ] = useState("");
  const [lines, setLines] = useState<L[]>([]);
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState("");
  const [fait, setFait] = useState<{ id: string; ref: string } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [paveDe, setPaveDe] = useState<number | null>(null);
  const byId = useMemo(() => new Map(produits.map((p) => [p.id, p])), [produits]);
  const trouves = clients.filter((c) => !rech || `${c.name} ${c.code} ${c.phone}`.toLowerCase().includes(rech.toLowerCase())).slice(0, 40);
  const visibles = produits.filter((p) => (!cat || p.categoryId === cat) && (!q || `${p.name} ${p.sku ?? ""}`.toLowerCase().includes(q.toLowerCase()))).slice(0, 120);
  const total = lines.reduce((s, l) => s + Math.round((byId.get(l.productId)?.priceCents ?? 0) * l.qty * (1 - l.remisePct / 100)), 0);

  async function choisir(c: Client) { setClient(c); setFiche(null); setFiche(await ficheClient(c.id)); }
  const ajouter = (p: Prod) => setLines((ls) => (ls.some((l) => l.productId === p.id) ? ls.map((l) => (l.productId === p.id ? { ...l, qty: l.qty + 1 } : l)) : [...ls, { productId: p.id, qty: 1, remisePct: 0 }]));
  const maj = (i: number, f: (l: L) => L | null) => setLines((ls) => ls.flatMap((l, k) => (k === i ? (f(l) ? [f(l)!] : []) : [l])));
  async function valider(type: "devis" | "commande") {
    if (!client) return;
    setOccupe(true); setMsg("");
    const r = await creerPieceTablette({ type, customerId: client.id, note, lines });
    setOccupe(false);
    if (!r.ok) { setMsg(r.error); return; }
    setFait({ id: r.id, ref: r.ref }); setLines([]); setNote("");
  }
  const du = fiche ? fiche.duCents : 0;

  return (
    <div className="mob mob-cmd">
      <header className="mob-bar">
        <Link href="/app" className="mob-btn" title="Retour"><ChevronLeft size={22} /></Link>
        <div className="mob-titre"><b>{client ? client.name : "Prise de commande"}</b><small>{shopName} · {commercial}</small></div>
        {client && <button type="button" className="mob-btn" onClick={() => { setClient(null); setFiche(null); setLines([]); setFait(null); }}><UserRound size={19} /> Changer de client</button>}
      </header>
      {paveDe !== null && lines[paveDe] && <PaveQte titre={`Quantité · ${byId.get(lines[paveDe].productId)?.name ?? ""}`} valeur={lines[paveDe].qty} decimal onClose={() => setPaveDe(null)} onOk={(n) => { const i = paveDe; maj(i, (x) => ({ ...x, qty: n })); setPaveDe(null); }} />}
      {!client ? (
        <div className="mob-clients">
          <label className="mob-recherche"><Search size={18} /><input autoFocus placeholder="Nom, code ou téléphone du client" value={rech} onChange={(e) => setRech(e.target.value)} /></label>
          <div className="mob-liste">
            {trouves.map((c) => <button key={c.id} type="button" onClick={() => choisir(c)}><b>{c.name}</b><small>{[c.code, c.phone].filter(Boolean).join(" · ")}</small></button>)}
            {!trouves.length && <p className="muted">Aucun client.</p>}
          </div>
        </div>
      ) : (
        <div className="mob-corps">
          <section className="mob-carte">
            {fiche && (
              <div className="mob-fiche">
                <span>Dû : <b className={fiche.maxCents && du > fiche.maxCents ? "neg" : ""}>{euros(du)}</b>{fiche.maxCents ? ` / plafond ${euros(fiche.maxCents)}` : ""}</span>
                <span className="mob-hist">{fiche.pieces.slice(0, 3).map((p) => <Link key={p.id} href={`/app/negoce/fiche?id=${p.id}`}>{p.ref} · {euros(p.ttcCents)}</Link>)}</span>
              </div>
            )}
            <div className="mob-cherche"><Search size={16} /><input placeholder="Article ou référence" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <nav className="mob-cats">
              <button type="button" className={!cat ? "on" : ""} onClick={() => setCat("")}>Tout</button>
              {categories.map((c) => <button key={c.id} type="button" className={cat === c.id ? "on" : ""} style={{ ["--c" as string]: c.color }} onClick={() => setCat(c.id)}><i />{c.name}</button>)}
            </nav>
            <div className="mob-articles">
              {visibles.map((p) => (
                <button key={p.id} type="button" className="mob-art" onClick={() => ajouter(p)}>
                  <span>{p.name}</span><b>{euros(p.priceCents)}</b>
                  {p.stock !== null && <small className={p.stock <= 0 ? "neg" : "muted"}>Stock {p.stock}</small>}
                </button>
              ))}
            </div>
          </section>
          <aside className="mob-panier">
            <div className="mob-lignes">
              {fait && <p className="mob-ok">{fait.ref} créé : <Link href={`/app/negoce/fiche?id=${fait.id}`}>ouvrir la pièce</Link> (acompte, livraison et facture se font depuis la fiche).</p>}
              {!lines.length && !fait && <p className="muted">Touche un article pour l&apos;ajouter.</p>}
              {lines.map((l, i) => {
                const p = byId.get(l.productId);
                return (
                  <div key={l.productId} className="mob-ligne">
                    <div className="mob-ligne-t"><b>{p?.name}</b><span>{euros(Math.round((p?.priceCents ?? 0) * l.qty * (1 - l.remisePct / 100)))}</span></div>
                    <div className="mob-ligne-a">
                      <button type="button" onClick={() => maj(i, (x) => (x.qty > 1 ? { ...x, qty: x.qty - 1 } : null))}><Minus size={18} /></button>
                      <em role="button" tabIndex={0} onClick={() => setPaveDe(i)}>{l.qty}</em>
                      <button type="button" onClick={() => maj(i, (x) => ({ ...x, qty: x.qty + 1 }))}><Plus size={18} /></button>
                      {remiseMax > 0 && (
                        <span className="mob-remise">
                          {[0, 5, 10, 15, 20, remiseMax <= 30 ? remiseMax : 0].filter((r, k, a) => r <= remiseMax && a.indexOf(r) === k).sort((a, b) => a - b).map((r) => <button key={r} type="button" className={l.remisePct === r ? "on" : ""} onClick={() => maj(i, (x) => ({ ...x, remisePct: r }))}>{r ? `${r} %` : "0"}</button>)}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <footer className="mob-pied">
              {msg && <p className="error">{msg}</p>}
              <input className="mob-note" maxLength={200} placeholder="Note pour la pièce" value={note} onChange={(e) => setNote(e.target.value)} />
              <div className="mob-total"><span>Total TTC</span><b>{euros(total)}</b></div>
              <div className="mob-actions">
                {natures.includes("devis") && <button type="button" className="btn" disabled={occupe || !lines.length} onClick={() => valider("devis")}>Devis</button>}
                {natures.includes("commande") && <button type="button" className="btn primary" disabled={occupe || !lines.length} onClick={() => valider("commande")}>Commande</button>}
                {!natures.length && <p className="muted">Active Devis ou Commande dans Administration &gt; Gestion commerciale.</p>}
              </div>
            </footer>
          </aside>
        </div>
      )}
    </div>
  );
}
