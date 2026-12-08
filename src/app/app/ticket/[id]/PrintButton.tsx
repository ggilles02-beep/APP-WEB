"use client";
import { useEffect } from "react";

export default function PrintButton({ auto = false }: { auto?: boolean }) {
  useEffect(() => {
    if (auto) window.setTimeout(() => window.print(), 300);
  }, [auto]);
  return (
    <button className="btn btn-primary" onClick={() => window.print()}>
      🖨 Imprimer
    </button>
  );
}
