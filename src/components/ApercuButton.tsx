"use client";
import { useState } from "react";
import { Eye } from "lucide-react";
import { TicketPreview } from "./TicketPreview";

/** Bouton « Aperçu » d'un ticket (consultation des ventes). */
export function ApercuButton({ id, number, facture }: { id: string; number?: number; facture?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn" onClick={() => setOpen(true)}><Eye size={16} /> Aperçu</button>
      {open && <TicketPreview facture={facture} id={id} number={number} imp={null} onClose={() => setOpen(false)} />}
    </>
  );
}
