import { refTicket } from "./numerotation-caisse";
import { libellePaiement } from "./modes-paiement";
import "server-only";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSaleDetail } from "./sale-detail";
import { caissesFor, PAYMENT_LABELS, formatVat, ticketModelFor, type TenantSettings } from "./metiers";
import { euros } from "./money";

type Tenant = { id: string; name: string; settings: TenantSettings };

/** Vente, modèle de ticket de sa caisse et logo éventuel. */
export async function loadTicket(tenant: Tenant, id: string) {
  const d = await getSaleDetail(tenant.id, id);
  if (!d) return null;
  const s = tenant.settings;
  const day = d.sale.dayId ? await db.query.days.findFirst({ where: and(eq(schema.days.tenantId, tenant.id), eq(schema.days.id, d.sale.dayId)) }) : undefined;
  const caisse = caissesFor(s).find((c) => (day ? c.code === day.caisseCode : c.label === d.sale.extra.caisse));
  const model = ticketModelFor(s, caisse);
  const logoUrl = model.showLogo && s.posLogo ? `/app/fichier/logo?v=${s.posLogo.version}` : null;
  return { ...d, caisse, model, logoUrl };
}

/** Coordonnées imprimées sous l'en-tête. */
export function shopLines(s: TenantSettings): string[] {
  const shop = s.shop ?? {};
  const co = s.company?.coordonnees ?? {};
  return [
    shop.legalName, shop.address, co.address2, co.address3,
    shop.zip || shop.city ? `${shop.zip ?? ""} ${shop.city ?? ""}`.trim() : "",
    shop.phone ? `Tél. ${shop.phone}` : "", shop.siret ? `SIRET ${shop.siret}` : "", shop.vatNumber ? `TVA ${shop.vatNumber}` : "",
  ].filter((x): x is string => !!x);
}

// « etablissement » (GYL 10 déc.) sert aux listes par magasin, pas au ticket imprimé.
const HIDDEN = new Set(["points", "etablissement"]);
export const extraLines = (extra: Record<string, string>) =>
  Object.entries(extra).filter(([k]) => !HIDDEN.has(k)).map(([k, v]) => `${k.charAt(0).toUpperCase() + k.slice(1)} : ${v}`);

/** Ticket en texte brut (imprimante ESC/POS ou e-mail), sur `width` colonnes. */
export function ticketText(tenant: Tenant, t: NonNullable<Awaited<ReturnType<typeof loadTicket>>>, width = 48): string[] {
  const { sale, model } = t;
  const sp = (a: string, b: string) => {
    const room = width - b.length - 1;
    const left = a.length > room ? a.slice(0, room) : a;
    return left + " ".repeat(Math.max(1, width - left.length - b.length)) + b;
  };
  const e = (c: number) => euros(c).replace(/[  ]/g, " ");
  const sep = "-".repeat(width);
  const out: string[] = [];
  out.push(`^=**${model.header || tenant.name}`);
  for (const l of shopLines(tenant.settings)) out.push(`^${l}`);
  out.push(sep, `Ticket N° ${refTicket(sale)}`, sale.createdAt.toLocaleString("fr-FR", { timeZone: "Europe/Paris" }));
  if (model.showSeller && t.user) out.push(`Vendeur : ${t.user.name}`);
  if (model.showCustomer && t.customer) out.push(`Client : ${t.customer.name}`);
  out.push(...extraLines(sale.extra), sep);
  for (const l of t.lines) {
    out.push(sp(l.label, e(l.totalCents)));
    out.push(`  ${l.quantity.toLocaleString("fr-FR")} x ${e(l.unitPriceCents)}${l.discountCents > 0 ? ` (remise -${e(l.discountCents)})` : ""}`);
    if (l.note) out.push(`  * ${l.note}`);
  }
  out.push(sep, "**" + sp("TOTAL TTC", e(sale.totalCents)));
  for (const p of t.payments) out.push(sp(libellePaiement(tenant.settings, p.method), e(p.amountCents)));
  if (sale.extra.points) out.push(`Points fidélité gagnés : ${sale.extra.points}`);
  if (model.showVatDetail) {
    out.push(sep, sp("TVA          HT", "TVA"));
    for (const [rate, v] of Object.entries(t.vat)) out.push(sp(`${formatVat(Number(rate)).padEnd(8)} ${e(v.ht)}`, e(v.tva)));
  }
  out.push(sep);
  for (const l of (model.footer || "").split("\n")) if (l.trim()) out.push(`^${l}`);
  if (model.showHash) out.push(`^Empreinte : ${sale.hash.slice(0, 16)}`);
  return out;
}
