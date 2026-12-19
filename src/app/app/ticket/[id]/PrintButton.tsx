"use client";
import { useEffect, useRef } from "react";
import { journaliserImpression } from "../actions";

// Chaque impression est journalisée (1re = original, suivantes = DUPLICATA, déjà affiché par la page).
export default function PrintButton({ auto = false, id }: { auto?: boolean; id: string }) {
  const fait = useRef(false);
  async function imprimer() {
    await journaliserImpression(id).catch(() => {});
    window.print();
  }
  useEffect(() => {
    if (auto && !fait.current) { fait.current = true; window.setTimeout(imprimer, 300); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto]);
  return (
    <button className="btn btn-primary" onClick={imprimer}>
      🖨 Imprimer
    </button>
  );
}
