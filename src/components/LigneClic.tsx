"use client";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

/** Ligne de tableau cliquable : ouvre la pièce (href) pour affecter les quantités avant génération. */
export function LigneClic({ href, children, titre, double = false }: { href: string; children: ReactNode; titre?: string; double?: boolean }) {
  const router = useRouter();
  // Consultation (GYL 11 déc.) : un clic sélectionne la ligne, un double-clic ouvre la pièce.
  if (double) {
    return (
      <tr className="ligne-clic" data-href={href} title={titre ?? "Double-clic pour ouvrir la pièce"}
        onClick={(e) => { const tr = e.currentTarget; tr.closest("tbody")?.querySelectorAll("tr.ligne-sel").forEach((x) => x.classList.remove("ligne-sel")); tr.classList.add("ligne-sel"); }}
        onDoubleClick={(e) => { if ((e.target as HTMLElement).closest("a,button,input,label")) return; window.getSelection()?.removeAllRanges(); router.push(href); }}>
        {children}
      </tr>
    );
  }
  return (
    <tr className="ligne-clic" data-href={href} title={titre ?? "Ouvrir la pièce"} onClick={(e) => { if ((e.target as HTMLElement).closest("a,button,input,label")) return; router.push(href); }}>
      {children}
    </tr>
  );
}
