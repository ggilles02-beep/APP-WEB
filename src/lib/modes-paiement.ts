// Modes de paiement (fournis + créés dans Paramètres) et opérations de caisse liées à un mode (GYL 10 déc.).
import { PAYMENT_LABELS, type TenantSettings } from "./metiers";

export const TYPES_MODE = { especes: "Espèces", carte: "Carte", cheque: "Chèque", titre: "Titre / ticket", avoir: "Avoir", bon: "Bon d'achat", virement: "Virement", autre: "Autre" } as const;
export type TypeMode = keyof typeof TYPES_MODE;
export type ModePaiement = { code: string; label: string; type: TypeMode; fourni?: boolean };

const FOURNIS: ModePaiement[] = [
  { code: "especes", label: PAYMENT_LABELS.especes, type: "especes", fourni: true },
  { code: "cb", label: PAYMENT_LABELS.cb, type: "carte", fourni: true },
  { code: "cheque", label: PAYMENT_LABELS.cheque, type: "cheque", fourni: true },
  { code: "ticket_resto", label: PAYMENT_LABELS.ticket_resto, type: "titre", fourni: true },
  { code: "avoir", label: PAYMENT_LABELS.avoir, type: "avoir", fourni: true },
];

/** Tous les modes connus : fournis (libellé modifiable) puis créés par le commerce. */
export function modesPaiement(s: TenantSettings | null | undefined): ModePaiement[] {
  const libelles = (s?.company?.libellesPaiement ?? {}) as Record<string, string>;
  const crees = (Array.isArray(s?.company?.modesPaiement) ? s!.company!.modesPaiement : []) as ModePaiement[];
  return [...FOURNIS.map((m) => ({ ...m, label: libelles[m.code] || m.label })), ...crees.filter((m) => m && m.code && !FOURNIS.some((f) => f.code === m.code))];
}
export function libellePaiement(s: TenantSettings | null | undefined, code: string) {
  return modesPaiement(s).find((m) => m.code === code)?.label ?? PAYMENT_LABELS[code] ?? code;
}
/** Libellés de tous les modes, pour les écrans qui affichent des totaux par mode. */
export function libellesPaiement(s: TenantSettings | null | undefined): Record<string, string> {
  return { ...PAYMENT_LABELS, ...Object.fromEntries(modesPaiement(s).map((m) => [m.code, m.label])) };
}

export type OperationCaisse = { code: string; label: string; sens: "entree" | "sortie"; mode: string; reglementLibre: boolean; commentaire: boolean; actif: boolean };
export function operationsCaisse(s: TenantSettings | null | undefined): OperationCaisse[] {
  return (Array.isArray(s?.company?.operationsCaisse) ? s!.company!.operationsCaisse : []) as OperationCaisse[];
}

/** Code à partir d'un libellé (« Bon d'achat » → bon_achat), unique dans la liste. */
export function codeDe(label: string, pris: string[]) {
  const base = label.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 20) || "mode";
  let c = base, i = 2;
  while (pris.includes(c)) c = `${base}_${i++}`;
  return c;
}
