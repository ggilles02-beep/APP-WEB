"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronLeft } from "lucide-react";
import { PavePin } from "../PaveQte";
import { ouvrirSessionServeur } from "../actions";

/** Changer de serveur sur la tablette : on touche son nom, puis son code. */
export function ChoixServeur({ actuel, serveurs }: { actuel: string; serveurs: { id: string; name: string }[] }) {
  const [choisi, setChoisi] = useState<{ id: string; name: string } | null>(null);
  const [err, setErr] = useState("");
  const [occupe, setOccupe] = useState(false);
  async function valider(pin: string) {
    if (!choisi) return;
    setOccupe(true); setErr("");
    const r = await ouvrirSessionServeur(choisi.id, pin);
    setOccupe(false);
    if (!r.ok) { setErr(r.error ?? "Erreur"); return; }
    window.location.href = "/app/mobilite";
  }
  return (
    <div className="mob">
      <header className="mob-bar">
        <Link href="/app/mobilite" className="mob-btn"><ChevronLeft size={22} /> Plan</Link>
        <div className="mob-titre"><b>Changer de serveur</b><small>Connecté : {actuel}</small></div>
      </header>
      <div className="mob-clients">
        <div className="mob-liste">
          {serveurs.map((s) => <button key={s.id} type="button" onClick={() => { setChoisi(s); setErr(""); }}><b>{s.name}</b></button>)}
          {!serveurs.length && <p className="muted">Aucun serveur n&apos;a de code. Le gérant le définit dans Utilisateurs.</p>}
        </div>
      </div>
      {choisi && <PavePin titre={`${choisi.name} · ton code`} erreur={err} occupe={occupe} onOk={valider} onClose={() => setChoisi(null)} />}
    </div>
  );
}
