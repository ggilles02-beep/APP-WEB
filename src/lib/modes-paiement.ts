// Modes de paiement (fournis + créés dans Paramètres) et opérations de caisse liées à un mode (GYL 10 déc.).
import { PAYMENT_LABELS, type TenantSettings } from "./metiers";

export const TYPES_MODE = { especes: "Espèces", carte: "Carte", cheque: "Chèque", titre: "Titre / ticket", avoir: "Avoir", bon: "Bon d'achat", virement: "Virement", autre: "Autre" } as const;
export type TypeMode = keyof typeof TYPES_MODE;
/** `code` = clé interne stable (stockée dans tickets, règlements, clôtures : jamais modifiée, chaîne NF525).
 *  `abrev` = code de 3 lettres affiché et saisi par l'utilisateur (GYL 11 déc.). */
export type ModePaiement = { code: string; abrev: string; label: string; type: TypeMode; fourni?: boolean };
export const ABREV_RE = /^[A-Z]{3}$/;
const ABREV_FOURNIES: Record<string, string> = { especes: "ESP", cb: "CBC", cheque: "CHQ", ticket_resto: "TKR", avoir: "AVR" };

const FOURNIS: Omit<ModePaiement, "abrev">[] = [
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
  const abrevs = (s?.company?.abrevPaiement ?? {}) as Record<string, string>;
  const liste = [...FOURNIS.map((m) => ({ ...m, abrev: abrevs[m.code] || ABREV_FOURNIES[m.code], label: libelles[m.code] || m.label })), ...crees.filter((m) => m && m.code && !FOURNIS.some((f) => f.code === m.code)).map((m) => ({ ...m, abrev: m.abrev || "" }))];
  // Modes créés avant cette règle : code de 3 lettres proposé d'après le libellé, unique.
  const pris = new Set(liste.map((m) => m.abrev).filter(Boolean));
  return liste.map((m) => { if (m.abrev) return m; const a = proposerAbrev(m.label, pris); pris.add(a); return { ...m, abrev: a }; });
}
export function libellePaiement(s: TenantSettings | null | undefined, code: string) {
  return modesPaiement(s).find((m) => m.code === code)?.label ?? PAYMENT_LABELS[code] ?? code;
}
/** Libellés de tous les modes, pour les écrans qui affichent des totaux par mode. */
export function libellesPaiement(s: TenantSettings | null | undefined): Record<string, string> {
  return { ...PAYMENT_LABELS, ...Object.fromEntries(modesPaiement(s).map((m) => [m.code, m.label])) };
}

export type OperationCaisse = { code: string; abrev?: string; label: string; sens: "entree" | "sortie"; mode: string; reglementLibre: boolean; commentaire: boolean; actif: boolean };
export const ABREV_OP_RE = /^[A-Z]{2,5}$/;
/** Liste type des opérations de caisse (GYL 15 déc.) : code de 3 à 5 lettres, sens et mode liés. ECART et EMP sont créées inactives (voir la page). */
export const OPERATIONS_TYPES: { abrev: string; label: string; sens: "entree" | "sortie"; mode: string; libre: boolean; comm: boolean; actif: boolean }[] = [
  { abrev: "ABA", label: "Acquisition de bon d'achat", sens: "entree", mode: "especes", libre: true, comm: false, actif: true },
  { abrev: "ABF", label: "Acquisition de bon d'achat de fidélité", sens: "entree", mode: "especes", libre: true, comm: false, actif: true },
  { abrev: "AFI", label: "Acquisition de bon d'achat fidélité", sens: "entree", mode: "especes", libre: true, comm: false, actif: true },
  { abrev: "BCA", label: "Acquisition de bon cadeau", sens: "entree", mode: "especes", libre: true, comm: false, actif: true },
  { abrev: "ECART", label: "Écart de caisse", sens: "sortie", mode: "especes", libre: false, comm: true, actif: false },
  { abrev: "ECC", label: "Encaissement de crédit", sens: "entree", mode: "especes", libre: true, comm: false, actif: true },
  { abrev: "ECD", label: "Encaissement de chèque différé", sens: "entree", mode: "cheque", libre: false, comm: false, actif: true },
  { abrev: "ED", label: "Entrée diverse", sens: "entree", mode: "especes", libre: false, comm: true, actif: true },
  { abrev: "EMP", label: "Échange de mode de paiement", sens: "entree", mode: "especes", libre: true, comm: true, actif: false },
  { abrev: "FD", label: "Fond de caisse", sens: "entree", mode: "especes", libre: false, comm: false, actif: true },
  { abrev: "FDI", label: "Frais divers", sens: "sortie", mode: "especes", libre: false, comm: true, actif: true },
  { abrev: "PRE", label: "Prélèvement", sens: "sortie", mode: "especes", libre: false, comm: true, actif: true },
  { abrev: "RA", label: "Remboursement d'arrhes", sens: "sortie", mode: "especes", libre: true, comm: false, actif: true },
  { abrev: "RAV", label: "Remboursement d'avoir", sens: "sortie", mode: "especes", libre: true, comm: false, actif: true },
  { abrev: "RBA", label: "Remboursement de bon d'achat", sens: "sortie", mode: "especes", libre: true, comm: false, actif: true },
  { abrev: "SD", label: "Sortie diverse", sens: "sortie", mode: "especes", libre: false, comm: true, actif: true },
  { abrev: "VA", label: "Versement d'arrhes", sens: "entree", mode: "especes", libre: true, comm: false, actif: true },
];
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

/** 3 lettres majuscules d'après un libellé (« Bon d'achat » → BON), unique parmi `pris`. */
export function proposerAbrev(label: string, pris: Iterable<string>) {
  const p = new Set(pris);
  const l = label.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z]/g, "");
  const base = (l + "XXX").slice(0, 3);
  if (!p.has(base)) return base;
  for (const c of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") { const a = base.slice(0, 2) + c; if (!p.has(a)) return a; }
  for (const c of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") for (const d of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") { const a = base[0] + c + d; if (!p.has(a)) return a; }
  return base;
}
