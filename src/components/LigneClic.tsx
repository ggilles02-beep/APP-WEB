"use client";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

/** Ligne de tableau cliquable : ouvre la pièce (href) pour affecter les quantités avant génération. */
export function LigneClic({ href, children, titre }: { href: string; children: ReactNode; titre?: string }) {
  const router = useRouter();
  return (
    <tr className="ligne-clic" data-href={href} title={titre ?? "Ouvrir la pièce"} onClick={(e) => { if ((e.target as HTMLElement).closest("a,button,input,label")) return; router.push(href); }}>
      {children}
    </tr>
  );
}
