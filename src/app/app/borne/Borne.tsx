"use client";
import { useEffect, useRef, useState } from "react";
import { euros } from "@/lib/money";
import { prixBorne, type PrixBorne } from "./actions";
import { signalerPoste } from "../caisse/connexion-actions";

/** Écran de la borne de prix : le client scanne un article, le prix (et le prix promo) s'affiche quelques secondes. */
export function Borne({ caisse, nom, message, delai, boutique, logo }: { caisse: string; nom: string; message: string; delai: number; boutique: string; logo: string | null }) {
  const champ = useRef<HTMLInputElement>(null);
  const [res, setRes] = useState<PrixBorne | null>(null);
  const minuterie = useRef<number>(0);

  useEffect(() => {
    const focus = () => champ.current?.focus();
    focus();
    const t = window.setInterval(focus, 2000);
    let posteId = "";
    try { posteId = window.localStorage.getItem("borne_id") ?? ""; if (!posteId) { posteId = `borne-${crypto.randomUUID()}`; window.localStorage.setItem("borne_id", posteId); } } catch { posteId = `borne-${Date.now()}`; }
    const signal = () => signalerPoste({ poste: posteId, caisse, type: "borne", appareil: nom }).catch(() => {});
    signal();
    const s = window.setInterval(signal, 20000);
    return () => { window.clearInterval(t); window.clearInterval(s); };
  }, [caisse, nom]);

  async function lire(code: string) {
    if (!code.trim()) return;
    const r = await prixBorne(code, caisse);
    setRes(r);
    window.clearTimeout(minuterie.current);
    minuterie.current = window.setTimeout(() => setRes(null), delai * 1000);
  }

  return (
    <div className="borne" onClick={() => champ.current?.focus()}>
      <header>{logo ? <img src={logo} alt="" /> : null}<b>{boutique}</b></header>
      <main>
        {!res && <p className="borne-attente">{message}</p>}
        {res && !res.ok && <p className="borne-inconnu">Article non trouvé</p>}
        {res && res.ok && (
          <div className="borne-prix">
            <h1>{res.nom}</h1>
            {res.promoCents != null ? (
              <p><s>{euros(res.prixCents)}</s> <strong>{euros(res.promoCents)}</strong>{res.unite}</p>
            ) : (
              <p><strong>{euros(res.prixCents)}</strong>{res.unite}</p>
            )}
          </div>
        )}
      </main>
      <input
        ref={champ}
        className="borne-champ"
        aria-label="Code article"
        autoComplete="off"
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); const v = e.currentTarget.value; e.currentTarget.value = ""; lire(v); } }}
      />
    </div>
  );
}
