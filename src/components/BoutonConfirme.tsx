"use client";

/** Bouton d'envoi qui demande confirmation (suppression…). */
export function BoutonConfirme({ message, className, children }: { message: string; className?: string; children: React.ReactNode }) {
  return <button className={className} onClick={(e) => { if (!window.confirm(message)) e.preventDefault(); }}>{children}</button>;
}
