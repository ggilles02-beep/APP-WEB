"use client";

import { useState } from "react";
import { DimSelects } from "@/components/DimSelects";
import type { DimCrit, DimOpts } from "@/lib/dimcrit";

/** Masque + une liste par dimension du masque : les listes suivent le masque choisi, sans recharger la fenêtre. */
export function InvDimensions({ opts, initial }: { opts: DimOpts; initial: DimCrit }) {
  const [v, setV] = useState<DimCrit>(initial);
  const set = (k: string, val: string) => setV((p) => (k === "masque" ? { masque: val } : { ...p, [k]: val }));
  return (
    <>
      {Object.entries(v).filter(([, x]) => x).map(([k, x]) => <input key={k} type="hidden" name={k} value={x} />)}
      <DimSelects opts={opts} values={v} onChange={set} idPrefix="inv" />
    </>
  );
}
