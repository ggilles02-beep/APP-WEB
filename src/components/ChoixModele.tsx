"use client";
import { useRouter, useSearchParams } from "next/navigation";

/** Choix du modèle au moment d'imprimer (recharge la pièce avec ce modèle). */
export function ChoixModele({ modeles, actuel }: { modeles: { id: string; nom: string }[]; actuel: string }) {
  const router = useRouter();
  const sp = useSearchParams();
  return (
    <label style={{ display: "flex", gap: ".4rem", alignItems: "center", margin: 0 }}>
      Modèle
      <select value={actuel} onChange={(e) => { const q = new URLSearchParams(sp.toString()); q.set("modele", e.target.value); router.replace(`?${q.toString()}`); }}>
        {modeles.map((m) => <option key={m.id} value={m.id}>{m.nom}</option>)}
      </select>
    </label>
  );
}
