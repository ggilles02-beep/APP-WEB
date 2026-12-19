import { FUSEAU } from "@/lib/fuseau";
import "server-only";
// Dates de péremption (GYL 10 déc.) : un lot par ligne de réception d'un article périssable.
// Début du lot = date d'achat (réception) ; fin = DLC saisie sur la ligne, sinon début + durée de conservation de la fiche.
// Quantité restante : le stock actuel est attribué aux lots les plus récents d'abord (les plus anciens sont vendus en premier).
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { TenantSettings } from "./metiers";

export const DELAIS_ALERTE = [10, 5, 1];
export const delaiAlerte = (s: TenantSettings) => { const v = Number(s.company?.alerteDlcJours); return DELAIS_ALERTE.includes(v) ? v : 5; };

export type LotDlc = {
  receptionId: string; ligne: number; ref: string; productId: string; name: string; sku: string | null; famille: string;
  debut: string; dlc: string | null; saisie: boolean; qty: number; restant: number; jours: number | null; etat: "perime" | "alerte" | "ok" | "sans";
};

const jour = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: FUSEAU });
const plusJours = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const ecart = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);

export async function lotsDlc(tenantId: string, s: TenantSettings): Promise<LotDlc[]> {
  const prods = await db.query.products.findMany({ where: eq(schema.products.tenantId, tenantId) });
  const parents = new Map(prods.map((p) => [p.id, p]));
  const perissable = (p: (typeof prods)[number]) => p.profile?.perissable === true || (p.parentId ? parents.get(p.parentId)?.profile?.perissable === true : false);
  const duree = (p: (typeof prods)[number]) => { const v = Number(p.profile?.dureeDlc ?? (p.parentId ? parents.get(p.parentId)?.profile?.dureeDlc : "")); return Number.isFinite(v) && v > 0 ? Math.round(v) : 0; };
  const cibles = new Map(prods.filter(perissable).map((p) => [p.id, p]));
  if (!cibles.size) return [];
  const recs = await db.query.receptions.findMany({ where: eq(schema.receptions.tenantId, tenantId) });
  const auj = jour(new Date()), alerte = delaiAlerte(s);
  const lots: LotDlc[] = [];
  for (const r of recs) (Array.isArray(r.lines) ? r.lines : []).forEach((l, i) => {
    const p = cibles.get(l.productId);
    if (!p || !(l.qty > 0)) return;
    const debut = jour(r.createdAt);
    const dlc = l.dlc || (duree(p) ? plusJours(debut, duree(p)) : null);
    const jours = dlc ? ecart(auj, dlc) : null;
    lots.push({
      receptionId: r.id, ligne: i, ref: `R${String(r.number).padStart(5, "0")}`, productId: p.id, name: p.name, sku: p.sku,
      famille: String(p.profile?.famille ?? (p.parentId ? parents.get(p.parentId)?.profile?.famille ?? "" : "")),
      debut, dlc, saisie: Boolean(l.dlc), qty: l.qty, restant: 0, jours, etat: jours == null ? "sans" : jours < 0 ? "perime" : jours <= alerte ? "alerte" : "ok",
    });
  });
  // Stock actuel réparti du lot le plus récent au plus ancien.
  for (const [pid, p] of cibles) {
    let reste = Math.max(0, p.stock ?? 0);
    for (const l of lots.filter((x) => x.productId === pid).sort((a, b) => b.debut.localeCompare(a.debut) || b.ref.localeCompare(a.ref))) {
      l.restant = Math.min(l.qty, reste); reste -= l.restant;
    }
  }
  return lots.sort((a, b) => (a.dlc ?? "9999").localeCompare(b.dlc ?? "9999"));
}

/** Lots encore en stock dont la date de fin est passée ou arrive dans le délai d'alerte. */
export async function lotsEnAlerte(tenantId: string, s: TenantSettings) {
  return (await lotsDlc(tenantId, s)).filter((l) => l.restant > 0 && (l.etat === "alerte" || l.etat === "perime"));
}

export async function majDlcLigne(tenantId: string, receptionId: string, ligne: number, dlc: string) {
  const r = await db.query.receptions.findFirst({ where: and(eq(schema.receptions.tenantId, tenantId), eq(schema.receptions.id, receptionId)) });
  if (!r || !r.lines[ligne]) return false;
  const lines = r.lines.map((l, i) => (i === ligne ? { ...l, dlc: /^\d{4}-\d{2}-\d{2}$/.test(dlc) ? dlc : undefined } : l));
  await db.update(schema.receptions).set({ lines }).where(eq(schema.receptions.id, r.id));
  return true;
}
