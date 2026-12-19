"use client";
import { useEffect, useRef } from "react";

export default function ImprimerJour({ auto = false }: { auto?: boolean }) {
  const fait = useRef(false);
  useEffect(() => {
    if (auto && !fait.current) { fait.current = true; window.setTimeout(() => window.print(), 300); }
  }, [auto]);
  return <button className="btn btn-primary" onClick={() => window.print()}>🖨 Imprimer</button>;
}
