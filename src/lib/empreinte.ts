// Corps de l'empreinte d'un ticket (NF525), partagé par le serveur et la caisse hors connexion (aucune dépendance Node : le navigateur l'importe).
// Version 1 (tickets d'avant le 18 déc. 2026) : prev, tenantId, caisse, number, total, vat, at, [cancels], lines.
// Version 2 : ajoute, AVANT les lignes, la version, le client, l'arrondi des espèces et les règlements (triés), pour qu'une modification
// directe en base d'un règlement, du client ou de l'arrondi rompe la chaîne. Les tickets en version 1 restent vérifiables.
export type BaseEmpreinte = { prev: string; tenantId: string; caisse: string; number: number; total: number; vat: number; at: string; cancels?: number; lines: [string | null, number, number][] };
export type ChampsV2 = { customer: string | null; arrondi: number; payments: [string, number][] };

export const VERSION_EMPREINTE = 2;

export function corpsEmpreinte(b: BaseEmpreinte, v2?: ChampsV2): string {
  const tete = { prev: b.prev, tenantId: b.tenantId, caisse: b.caisse, number: b.number, total: b.total, vat: b.vat, at: b.at, ...(b.cancels !== undefined ? { cancels: b.cancels } : {}) };
  if (!v2) return JSON.stringify({ ...tete, lines: b.lines });
  const payments = [...v2.payments].sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] - y[1]));
  return JSON.stringify({ v: 2, ...tete, customer: v2.customer ?? "", arrondi: v2.arrondi, payments, lines: b.lines });
}
