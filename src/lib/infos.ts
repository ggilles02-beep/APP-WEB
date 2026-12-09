// En-tête de pièce (GYL, 9 déc. : « rajouter le commercial, le numéro de la pièce qui apparaîtra une fois validée,
// la référence interne et la devise de la pièce »).
import type { InfosPiece } from "@/db/schema";
export type { InfosPiece };

export const DEVISES: [string, string][] = [
  ["EUR", "EUR · Euro"], ["USD", "USD · Dollar US"], ["GBP", "GBP · Livre sterling"], ["CHF", "CHF · Franc suisse"],
  ["CAD", "CAD · Dollar canadien"], ["MAD", "MAD · Dirham marocain"], ["XOF", "XOF · Franc CFA (UEMOA)"], ["XAF", "XAF · Franc CFA (CEMAC)"],
  ["DZD", "DZD · Dinar algérien"], ["TND", "TND · Dinar tunisien"], ["JPY", "JPY · Yen"], ["CNY", "CNY · Yuan"],
];

export function lireInfos(f: FormData): InfosPiece {
  const v = (k: string, n: number) => String(f.get(k) ?? "").trim().slice(0, n);
  const i: InfosPiece = {};
  const e = v("info_etab", 20); if (e) i.etablissement = e;
  const c = v("info_commercial", 80); if (c) i.commercial = c;
  const r = v("info_ref", 60); if (r) i.refInterne = r;
  const d = v("info_devise", 3).toUpperCase(); if (d) i.devise = d;
  return i;
}

/** Ligne reprise à l'impression. */
export function texteInfos(i: InfosPiece | null | undefined, nomEtab?: (code: string) => string | undefined): string | null {
  if (!i) return null;
  const t = [i.etablissement && `Établissement : ${nomEtab?.(i.etablissement) ?? i.etablissement}`, i.commercial && `Commercial : ${i.commercial}`, i.refInterne && `Réf. interne : ${i.refInterne}`, i.devise && i.devise !== "EUR" && `Devise : ${i.devise}`].filter(Boolean);
  return t.length ? t.join(" · ") : null;
}
