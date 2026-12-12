"use client";
import { useEffect, useRef, useState } from "react";
import { X, Send, Plus } from "lucide-react";
import { FourmiEuro } from "./FourmiEuro";

type Msg = { role: "user" | "assistant"; content: string };

/** Fourmi cliquable en bas à droite : panneau de discussion (aide à l'utilisation). L'historique est gardé sur cet appareil, par utilisateur. */
export function AideFourmi({ userId }: { userId: string }) {
  const cle = `aide-historique:${userId}`;
  const [ouvert, setOuvert] = useState(false);
  const [dansFenetre, setDansFenetre] = useState(false); // page affichée dans une fenêtre flottante : une seule fourmi, celle de l'écran du dessous
  useEffect(() => { setDansFenetre(window.self !== window.top); }, []);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [texte, setTexte] = useState("");
  const [attente, setAttente] = useState(false);
  const fin = useRef<HTMLDivElement>(null);
  useEffect(() => { try { setMsgs(JSON.parse(localStorage.getItem(cle) ?? "[]")); } catch { /* vide */ } }, [cle]);
  useEffect(() => { try { localStorage.setItem(cle, JSON.stringify(msgs.slice(-40))); } catch { /* plein */ } fin.current?.scrollIntoView({ block: "end" }); }, [msgs, cle, ouvert]);

  async function envoyer() {
    const q = texte.trim();
    if (!q || attente) return;
    const suite: Msg[] = [...msgs, { role: "user", content: q }];
    setMsgs(suite); setTexte(""); setAttente(true);
    try {
      const r = await fetch("/app/aide", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ messages: suite }) });
      const j = (await r.json()) as { message?: string };
      setMsgs([...suite, { role: "assistant", content: j.message ?? "Pas de réponse." }]);
    } catch {
      setMsgs([...suite, { role: "assistant", content: "La fourmi a besoin d'internet : la connexion est indisponible pour le moment." }]);
    }
    setAttente(false);
  }

  return (
    <>
      {!ouvert && !dansFenetre && <button type="button" className="aide-bouton" onClick={() => setOuvert(true)} aria-label="Ouvrir la fourmi qui répond" title="Besoin d'aide ?"><FourmiEuro className="aide-ico" /></button>}
      {ouvert && (
        <section className="aide-panneau" aria-label="La fourmi qui répond">
          <header>
            <b>La fourmi</b>
            <span className="spacer" />
            <button type="button" className="btn btn-sm" onClick={() => setMsgs([])} title="Nouvelle discussion"><Plus size={14} /> Nouvelle</button>
            <button type="button" className="btn btn-sm" onClick={() => setOuvert(false)} aria-label="Fermer"><X size={14} /></button>
          </header>
          <div className="aide-fil">
            {!msgs.length && <p className="muted">Pose-moi une question sur l&apos;utilisation du logiciel.</p>}
            {msgs.map((m, i) => <p key={i} className={`aide-msg ${m.role}`}>{m.content}</p>)}
            {attente && <p className="aide-msg assistant muted">…</p>}
            <div ref={fin} />
          </div>
          <form className="aide-saisie" onSubmit={(e) => { e.preventDefault(); envoyer(); }}>
            <input value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="Ta question" aria-label="Ta question" maxLength={1500} autoFocus />
            <button className="btn btn-primary" disabled={attente || !texte.trim()} aria-label="Envoyer"><Send size={16} /></button>
          </form>
        </section>
      )}
    </>
  );
}
