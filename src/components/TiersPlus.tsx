"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, X } from "lucide-react";

/**
 * Bouton « + » à côté du fournisseur ou du client d'une pièce (GYL 9 déc. : « pouvoir créer un fournisseur ou un client
 * en saisie de pièce ») : la fiche complète s'ouvre en fenêtre ; une fois enregistrée, la fenêtre se ferme, le nouveau
 * tiers est choisi dans la pièce et la saisie en cours est conservée.
 */
export function TiersPlus({ kind, cible }: { kind: "fournisseur" | "client"; cible: string }) {
  const [ouvert, setOuvert] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const router = useRouter();
  const src = kind === "fournisseur" ? "/app/data/fournisseurs/fiche" : "/app/clients/fiche";

  useEffect(() => {
    if (!ouvert) return;
    const t = window.setInterval(() => {
      const w = frame.current?.contentWindow;
      let loc: Location | undefined;
      try { loc = w?.location; } catch { return; }
      if (!loc || !loc.search.includes("ok=")) return;
      const sp = new URLSearchParams(loc.search);
      const doc = frame.current!.contentDocument!;
      const nom = kind === "fournisseur"
        ? (doc.querySelector<HTMLInputElement>("#f-name")?.value ?? "").trim()
        : (doc.querySelector("main h1")?.childNodes[0]?.textContent ?? "").trim();
      const id = kind === "client" ? sp.get("id") : null;
      choisir(nom, id);
      setOuvert(false);
    }, 300);
    return () => window.clearInterval(t);
  });

  function choisir(nom: string, id: string | null) {
    const el = document.getElementById(cible) as HTMLInputElement | HTMLSelectElement | null;
    if (!el) return;
    if (el instanceof HTMLSelectElement && id) {
      if (![...el.options].some((o) => o.value === id)) el.add(new Option(nom || "Nouveau client", id));
      el.value = id;
    } else if (el instanceof HTMLInputElement) {
      el.value = nom;
    }
    el.dispatchEvent(new Event("change", { bubbles: true }));
    router.refresh(); // listes de choix à jour (la saisie en cours est gardée)
  }

  return (
    <>
      <button type="button" className="tiers-plus" title={kind === "fournisseur" ? "Créer un fournisseur" : "Créer un client"} aria-label={kind === "fournisseur" ? "Créer un fournisseur" : "Créer un client"} onClick={() => setOuvert(true)}><Plus size={14} /></button>
      {ouvert && (
        <div className="fw-bg" onMouseDown={(e) => e.target === e.currentTarget && setOuvert(false)}>
          <div className="fw" role="dialog" aria-label={kind === "fournisseur" ? "Nouveau fournisseur" : "Nouveau client"}>
            <div className="fw-bar"><b>{kind === "fournisseur" ? "Nouveau fournisseur" : "Nouveau client"}</b><span className="spacer" /><button type="button" className="fw-close" aria-label="Fermer" onClick={() => setOuvert(false)}><X size={18} /></button></div>
            <iframe ref={frame} src={src} title={kind === "fournisseur" ? "Nouveau fournisseur" : "Nouveau client"} />
          </div>
        </div>
      )}
    </>
  );
}
