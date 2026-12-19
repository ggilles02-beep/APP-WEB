"use client";
import { useState } from "react";

/** Barre d'aperçu : Imprimer, Télécharger le PDF, Fermer (sans impression automatique). */
export function ApercuBarre({ cible, fichier = "document", retour }: { cible: string; fichier?: string; retour?: string }) {
  const [enCours, setEnCours] = useState(false);

  async function pdf() {
    const el = document.querySelector(cible) as HTMLElement | null;
    if (!el) return;
    setEnCours(true);
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas-pro"), import("jspdf")]);
      const pages = Array.from(el.querySelectorAll<HTMLElement>(":scope > .dr-page")).length ? Array.from(el.querySelectorAll<HTMLElement>(":scope > .dr-page")) : [el];
      const doc = new jsPDF({ unit: "mm", format: "a4" });
      const L = 210, H = 297;
      let premiere = true;
      for (const p of pages) {
        const canvas = await html2canvas(p, {
          scale: 2, backgroundColor: "#ffffff", useCORS: true,
          onclone: (d) => d.querySelectorAll<HTMLElement>(".dr-apercu").forEach((e) => { e.style.boxShadow = "none"; }),
          ignoreElements: (n) => n instanceof HTMLElement && (n.dataset.apercuBarre !== undefined || n.classList.contains("no-print")),
        });
        // Découpe en pages A4 de la hauteur rendue.
        const pxParMm = canvas.width / L;
        const hauteurPage = Math.floor(H * pxParMm);
        for (let y = 0; y < canvas.height; y += hauteurPage) {
          const h = Math.min(hauteurPage, canvas.height - y);
          if (h < 4 && !premiere) break;
          const part = document.createElement("canvas");
          part.width = canvas.width; part.height = h;
          part.getContext("2d")!.drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
          if (!premiere) doc.addPage();
          premiere = false;
          doc.addImage(part.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, L, h / pxParMm);
        }
      }
      doc.save(`${fichier.replace(/[^\w\-]+/g, "_")}.pdf`);
    } finally {
      setEnCours(false);
    }
  }

  function fermer() {
    if (window.opener && !window.opener.closed) { window.close(); return; }
    if (retour) { window.location.href = retour; return; }
    if (window.history.length > 1) window.history.back();
    else window.close();
  }

  return (
    <span className="apercu-barre no-print" data-apercu-barre="">
      <button type="button" className="btn btn-primary" onClick={() => window.print()}>🖨 Imprimer</button>
      <button type="button" className="btn" onClick={pdf} disabled={enCours}>{enCours ? "PDF en cours…" : "⬇ Télécharger le PDF"}</button>
      <button type="button" className="btn" onClick={fermer}>✕ Fermer</button>
    </span>
  );
}
