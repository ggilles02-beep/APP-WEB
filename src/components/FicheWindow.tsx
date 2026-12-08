"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ExternalLink, X } from "lucide-react";

/** Adresses qui s'ouvrent dans une fenêtre au-dessus de l'écran en cours (fiches et formulaires). */
const FICHES: { test: RegExp; title: string }[] = [
  { test: /^\/app\/clients\/fiche(\?|$)/, title: "Fiche client" },
  { test: /^\/app\/data\/fournisseurs\/fiche(\?|$)/, title: "Fiche fournisseur" },
  { test: /^\/app\/data\/etablissements\/fiche(\?|$)/, title: "Fiche établissement" },
  { test: /^\/app\/articles\?(.*&)?edit=/, title: "Fiche article" },
  { test: /^\/app\/articles\/fiche(\?|$)/, title: "Fiche article" },
  { test: /^\/app\/stock\/article(\?|$)/, title: "Stock de l'article" },
  { test: /^\/app\/parametres\/caisses\/fiche(\?|$)/, title: "Fiche caisse" },
  { test: /^\/app\/parametres\/categories\/fiche(\?|$)/, title: "Catégorie d'articles" },
  { test: /^\/app\/parametres\/societe\/utilisateur(\?|$)/, title: "Fiche utilisateur" },
  { test: /^\/app\/ventes\/[0-9a-f-]{36}(\?|$)/, title: "Ticket" },
  { test: /^\/app\/ventes\/modifier(\?|$)/, title: "Correction de ticket" },
  { test: /^\/app\/stock\/commandes\/fiche(\?|$)/, title: "Commande fournisseur" },
  { test: /^\/app\/stock\/receptions\/fiche(\?|$)/, title: "Réception" },
  { test: /^\/app\/stock\/inventaires\/fiche(\?|$)/, title: "Inventaire" },
];
export function ficheTitle(href: string) {
  return FICHES.find((f) => f.test.test(href))?.title ?? null;
}

type Win = { href: string; title: string };

/**
 * Fenêtre de fiche : la page s'affiche dans un cadre, sans menu. Après un enregistrement qui
 * ramène vers une liste, la fenêtre se ferme et l'écran du dessous est rafraîchi.
 */
export function FicheWindow({ win, onClose: close }: { win: Win; onClose: (changed: boolean, lastHref: string) => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [title, setTitle] = useState(win.title);
  const loads = useRef(0);
  const last = useRef(win.href);
  const onClose = useCallback((changed: boolean) => close(changed, last.current), [close]);
  const drag = useRef<{ dx: number; dy: number } | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && fermer();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // La page de la fenêtre navigue sans recharger (enregistrement, liens) : on suit son adresse.
  function check() {
    const loc = frame.current?.contentWindow?.location;
    if (!loc || loc.href === "about:blank") return;
    const href = loc.pathname + loc.search;
    if (href === last.current && loads.current > 0) return;
    loads.current += 1;
    last.current = href;
    const t = ficheTitle(href);
    if (t) setTitle(t);
    else if (loads.current > 1) onClose(true); // enregistré : retour à une liste
  }
  const onLoad = check;
  useEffect(() => {
    const id = window.setInterval(check, 300);
    return () => window.clearInterval(id);
  });

  // À la fermeture, on relit d'abord l'adresse de la fiche (un enregistrement tout juste fait compte comme un changement).
  function fermer() { check(); onClose(loads.current > 1); }

  function startDrag(e: React.PointerEvent) {
    if (window.innerWidth < 760 || (e.target as HTMLElement).closest("button,a")) return;
    const box = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
    drag.current = { dx: e.clientX - box.left, dy: e.clientY - box.top };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function moveDrag(e: React.PointerEvent) {
    if (!drag.current) return;
    setPos({ x: Math.max(0, Math.min(window.innerWidth - 120, e.clientX - drag.current.dx)), y: Math.max(0, Math.min(window.innerHeight - 50, e.clientY - drag.current.dy)) });
  }

  return (
    <div className="fw-bg" onMouseDown={(e) => e.target === e.currentTarget && fermer()}>
      <div className={`fw ${pos ? "moved" : ""}`} style={pos ? { left: pos.x, top: pos.y } : undefined} role="dialog" aria-label={title}>
        <div className="fw-bar" onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={() => (drag.current = null)}>
          <button className="fw-back" onClick={() => fermer()}><ArrowLeft size={20} /> Retour</button>
          <b>{title}</b>
          <span className="spacer" />
          <a className="icon-btn fw-tab" href={win.href} target="_blank" rel="noreferrer" title="Ouvrir dans un nouvel onglet"><ExternalLink size={17} /></a>
          <button className="icon-btn fw-close" onClick={() => fermer()} title="Fermer (Échap)" aria-label="Fermer"><X size={19} /></button>
        </div>
        <iframe ref={frame} src={win.href} title={title} onLoad={onLoad} />
      </div>
    </div>
  );
}

/** Ouvre en fenêtre tout lien vers une fiche (clic simple ; Ctrl/Cmd-clic garde le nouvel onglet). */
export function useFicheLinks(onOpen: (w: Win) => void) {
  useEffect(() => {
    if (window.self !== window.top) return; // déjà dans une fenêtre : navigation normale
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement).closest("a");
      if (!a || a.target === "_blank" || a.hasAttribute("download") || a.dataset.pleinePage !== undefined) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      const href = url.pathname + url.search;
      const title = ficheTitle(href);
      if (!title) return;
      e.preventDefault();
      e.stopPropagation();
      onOpen({ href, title });
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [onOpen]);
}
