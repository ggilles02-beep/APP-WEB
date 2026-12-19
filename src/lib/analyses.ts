import { FUSEAU } from "@/lib/fuseau";
import { quantitesEtab } from "./stock-etab";
import { libellePaiement } from "./modes-paiement";
import "server-only";
// Moteur d'analyse du module STATISTICS : lit les ventes, règlements ou le stock, regroupe et calcule les mesures.
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { betweenDays } from "./periode";
import { todayParis } from "./encaissements";
import { caissesFor, PAYMENT_LABELS, formatVat, type TenantSettings } from "./metiers";
import { dimensionsFor } from "./societe";
import { etabVente } from "./ventes-etab";
import { lireAxes } from "./declinaisons";
import { AXES, MESURES, type Modele } from "./analyses-modeles";

type Tenant = { id: string; metier: string; settings: TenantSettings };

/** Dates du et au (incluses) d'une période. */
export function bornes(periode: string, du?: string, au?: string): { from: string; to: string } {
  const today = todayParis();
  const d = new Date(today + "T12:00:00Z");
  const iso = (x: Date) => x.toISOString().slice(0, 10);
  const add = (n: number) => { const x = new Date(d); x.setUTCDate(x.getUTCDate() + n); return x; };
  const valid = (x?: string) => (x && /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : undefined);
  switch (periode) {
    case "hier": return { from: iso(add(-1)), to: iso(add(-1)) };
    case "semaine": return { from: iso(add(-((d.getUTCDay() + 6) % 7))), to: today };
    case "mois": return { from: today.slice(0, 8) + "01", to: today };
    case "mois_prec": {
      const first = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1));
      const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 0));
      return { from: iso(first), to: iso(last) };
    }
    case "30j": return { from: iso(add(-29)), to: today };
    case "annee": return { from: today.slice(0, 4) + "-01-01", to: today };
    case "12m": return { from: iso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 11, 1))), to: today };
    case "perso": {
      const from = valid(du) ?? today.slice(0, 4) + "-01-01";
      const to = valid(au) ?? today;
      return { from, to: to < from ? from : to };
    }
    default: return { from: today, to: today };
  }
}

export type Ligne = { cles: string[]; ordre: string[]; v: Record<string, number> };
export type Resultat = { lignes: Ligne[]; total: Record<string, number>; cols?: string[]; from: string; to: string; nomsAxes: string[] };

const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

function parisParts(date: Date) {
  const f = new Intl.DateTimeFormat("fr-FR", { timeZone: FUSEAU, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
  const p = Object.fromEntries(f.formatToParts(date).map((x) => [x.type, x.value]));
  return { y: p.year, m: p.month, d: p.day, h: p.hour };
}
/** Valeur affichée et clé de tri d'un axe de temps. */
function axeTemps(axe: string, date: Date): [string, string] {
  const { y, m, d, h } = parisParts(date);
  const day = new Date(Date.UTC(+y, +m - 1, +d));
  switch (axe) {
    case "jour": return [`${d}/${m}/${y}`, `${y}${m}${d}`];
    case "mois": return [`${MOIS[+m - 1]} ${y}`, `${y}${m}`];
    case "annee": return [y, y];
    case "heure": return [`${h} h`, h];
    case "joursemaine": { const i = (day.getUTCDay() + 6) % 7; return [JOURS[i], String(i)]; }
    case "semaine": {
      const t = new Date(day); t.setUTCDate(t.getUTCDate() + 3 - ((t.getUTCDay() + 6) % 7));
      const y1 = new Date(Date.UTC(t.getUTCFullYear(), 0, 4));
      const w = 1 + Math.round(((t.getTime() - y1.getTime()) / 86400000 - 3 + ((y1.getUTCDay() + 6) % 7)) / 7);
      return [`S${String(w).padStart(2, "0")} ${t.getUTCFullYear()}`, `${t.getUTCFullYear()}${String(w).padStart(2, "0")}`];
    }
  }
  return ["", ""];
}

type Prod = typeof schema.products.$inferSelect;
type Ctx = { prods: Map<string, Prod>; cats: Map<string, string>; dimNoms: string[] };

/** Valeur d'un axe « article » pour un produit (catégorie, famille, dimension…). */
function axeProduit(axe: string, p: Prod | undefined, label: string, c: Ctx): string {
  if (!p) return axe === "article" || axe === "generique" ? label : "(non renseigné)";
  const parent = p.parentId ? c.prods.get(p.parentId) : undefined;
  const pr = (k: string) => { const v = p.profile[k] ?? parent?.profile[k]; return typeof v === "string" && v ? v : "(non renseigné)"; };
  switch (axe) {
    case "article": return p.name;
    case "generique": return parent?.name ?? p.name;
    case "categorie": return (p.categoryId && c.cats.get(p.categoryId)) || "(sans catégorie)";
    case "rayon": case "famille": case "sousFamille": case "saison": case "marque": case "collection": case "fournisseur": return pr(axe);
    case "dim1": case "dim2": case "dim3": {
      const n = Number(axe.slice(3));
      if (!parent || !p.variant) return "(sans dimension)";
      const axesP = lireAxes(parent.profile);
      const i = axesP.findIndex((a) => a.dim === n);
      return i >= 0 ? p.variant.values[i] ?? "(sans dimension)" : "(sans dimension)";
    }
  }
  return "";
}

function filtreProduit(m: Modele, p: Prod | undefined, c: Ctx) {
  const f = m.filtres ?? {};
  if (f.categorie && (!p || p.categoryId !== f.categorie)) return false;
  for (const k of ["rayon", "famille", "marque"] as const) if (f[k] && axeProduit(k, p, "", c) !== f[k]) return false;
  return true;
}

/** Exécute une analyse. */
export async function executer(t: Tenant, m: Modele, du?: string, au?: string): Promise<Resultat> {
  const { from, to } = bornes(m.periode, du, au);
  const [prods, cats, users, custs] = await Promise.all([
    db.query.products.findMany({ where: eq(schema.products.tenantId, t.id) }),
    db.query.categories.findMany({ where: eq(schema.categories.tenantId, t.id) }),
    db.query.users.findMany({ where: eq(schema.users.tenantId, t.id), columns: { id: true, name: true } }),
    db.query.customers.findMany({ where: eq(schema.customers.tenantId, t.id), columns: { id: true, name: true } }),
  ]);
  const c: Ctx = { prods: new Map(prods.map((p) => [p.id, p])), cats: new Map(cats.map((x) => [x.id, x.name])), dimNoms: dimensionsFor(t.settings, t.metier).noms };
  const uName = new Map(users.map((u) => [u.id, u.name]));
  const cName = new Map(custs.map((u) => [u.id, u.name]));
  const caisses = caissesFor(t.settings);
  const f = m.filtres ?? {};
  const etabsAn = (f.etab ?? "").split(",").filter(Boolean);
  const groups = new Map<string, { cles: string[]; ordre: string[]; v: Record<string, number>; tickets: Set<string> }>();
  const totalTickets = new Set<string>();
  const ticketTotal = new Map<string, number>();
  const ticketQte = new Map<string, number>();
  const total: Record<string, number> = {};
  const add = (cles: [string, string][], vals: Record<string, number>, ticket?: string) => {
    const key = cles.map((x) => x[0]).join("\u0001");
    let g = groups.get(key);
    if (!g) { g = { cles: cles.map((x) => x[0]), ordre: cles.map((x) => x[1]), v: {}, tickets: new Set() }; groups.set(key, g); }
    for (const [k, v] of Object.entries(vals)) { g.v[k] = (g.v[k] ?? 0) + v; total[k] = (total[k] ?? 0) + v; }
    if (ticket) { g.tickets.add(ticket); totalTickets.add(ticket); }
  };

  if (m.source === "achats") {
    // Achats = lignes des réceptions fournisseurs de la période (le fournisseur est celui de la réception).
    const recs = await db.query.receptions.findMany({ where: and(eq(schema.receptions.tenantId, t.id), betweenDays(schema.receptions.createdAt, from, to)) });
    for (const r of recs) {
      if (etabsAn.length && !etabsAn.includes(r.infos?.etablissement ?? "")) continue;
      for (const l of r.lines) {
        const p = c.prods.get(l.productId);
        if (!filtreProduit(m, p, c)) continue;
        const cles = m.axes.map((a): [string, string] => {
          if (AXES.find((x) => x.key === a)?.temps) return axeTemps(a, r.createdAt);
          if (a === "fournisseur") return [r.supplier, r.supplier];
          const v = axeProduit(a, p, l.name, c);
          return [v, v];
        });
        add(cles, { montant_achat: Math.round(l.qty * (l.unitCostCents ?? 0)), qte_achat: l.qty }, r.id);
      }
    }
  } else if (m.source === "negoce") {
    // Ventes négoce = lignes des factures dont la date tombe dans la période.
    // Les avoirs comptent en négatif ; les acomptes et leurs déductions sont neutres (seules les lignes d'articles comptent).
    const facts = (await db.query.salesDocs.findMany({ where: and(eq(schema.salesDocs.tenantId, t.id), inArray(schema.salesDocs.type, ["facture", "avoir", "avoir_stock"])) })).filter((d) => d.date >= from && d.date <= to);
    for (const d of facts) {
      if (etabsAn.length && !etabsAn.includes(d.infos?.etablissement ?? "")) continue;
      const dt = new Date(d.date + "T12:00:00Z");
      const sg = d.type === "avoir" || d.type === "avoir_stock" ? -1 : 1;
      for (const l of d.lines) {
        if (!l.productId) continue;
        const p = c.prods.get(l.productId);
        if (!filtreProduit(m, p, c)) continue;
        const cles = m.axes.map((a): [string, string] => {
          if (AXES.find((x) => x.key === a)?.temps) return axeTemps(a, dt);
          if (a === "client") return [d.customerName, d.customerName];
          if (a === "tva") return [formatVat(l.vatRate), String(l.vatRate).padStart(5, "0")];
          const v = axeProduit(a, p, l.name, c);
          return [v, v];
        });
        const ht = Math.round(l.qty * l.priceCents * (1 - (l.remisePct || 0) / 100));
        const tva = Math.round((ht * l.vatRate) / 10000);
        const cout = p?.costCents != null ? Math.round(p.costCents * l.qty) : null;
        add(cles, { ca_ht: sg * ht, tva: sg * tva, ca_ttc: sg * (ht + tva), quantite: sg * l.qty, marge: cout === null ? 0 : sg * (ht - cout), _ht_coute: cout === null ? 0 : sg * ht }, d.type === "facture" ? d.id : undefined);
      }
    }
  } else if (m.source === "stock") {
    const parEtab = etabsAn.length ? await quantitesEtab(t.id, t.settings, etabsAn) : null;
    for (const p of prods) {
      if (!p.active || p.stock === null) continue;
      if (prods.some((k) => k.parentId === p.id)) continue; // le stock est suivi sur les articles dimensionnés
      if (!filtreProduit(m, p, c)) continue;
      const cles = m.axes.map((a) => { const v = axeProduit(a, p, p.name, c); return [v, v] as [string, string]; });
      const q = parEtab ? parEtab.get(p.id) ?? 0 : p.stock ?? 0;
      add(cles, { stock_qte: q, valeur_achat: Math.max(0, q) * (p.costCents ?? 0), valeur_vente: Math.max(0, q) * p.priceCents, nb_articles: 1, ruptures: q <= 0 ? 1 : 0 });
    }
  } else {
    const sales = await db.query.sales.findMany({ where: and(eq(schema.sales.tenantId, t.id), betweenDays(schema.sales.createdAt, from, to)) });
    const days = await db.query.days.findMany({ where: eq(schema.days.tenantId, t.id), columns: { id: true, caisseCode: true, caisseLabel: true } });
    const dayCaisse = new Map(days.map((d) => [d.id, d.caisseLabel || d.caisseCode]));
    const caisseOf = (s: (typeof sales)[number]) => (s.dayId && dayCaisse.get(s.dayId)) || s.extra.caisse || caisses[0]?.label || "Caisse";
    const etabs = (f.etab ?? "").split(",").filter(Boolean);
    const dayCode = new Map(days.map((d) => [d.id, d.caisseCode]));
    const etabOk = (s: (typeof sales)[number]) => !etabs.length || etabs.includes(etabVente(t.settings, s.extra, (s.dayId && dayCode.get(s.dayId)) || caisses.find((c) => c.label === s.extra.caisse)?.code || ""));
    const keep = sales.filter((s) => etabOk(s) &&
      (!f.vendeur || uName.get(s.userId ?? "") === f.vendeur) && (!f.caisse || caisseOf(s) === f.caisse) && (!f.clientsSeuls || !!s.customerId));
    const ids = keep.map((s) => s.id);
    const saleAxe = (a: string, s: (typeof sales)[number]): [string, string] | null => {
      if (AXES.find((x) => x.key === a)?.temps) return axeTemps(a, s.createdAt);
      if (a === "vendeur") { const v = uName.get(s.userId ?? "") ?? "(inconnu)"; return [v, v]; }
      if (a === "caisse") { const v = caisseOf(s); return [v, v]; }
      if (a === "client") { const v = s.customerId ? cName.get(s.customerId) ?? "(client supprimé)" : "Client de passage"; return [v, v]; }
      if (a === "service" || a === "table" || a === "prestataire") { const v = s.extra[a] || "(non renseigné)"; return [v, a === "table" ? v.padStart(6, "0") : v]; }
      return null;
    };
    if (m.source === "reglements") {
      const pays = ids.length ? await db.query.payments.findMany({ where: inArray(schema.payments.saleId, ids) }) : [];
      const byId = new Map(keep.map((s) => [s.id, s]));
      for (const p of pays) {
        if (f.mode && p.method !== f.mode) continue;
        const s = byId.get(p.saleId)!;
        const cles = m.axes.map((a): [string, string] => (a === "mode" ? [libellePaiement(t.settings, p.method), p.method] : saleAxe(a, s) ?? ["", ""]));
        add(cles, { montant: p.amountCents, nb_reglements: 1 }, s.id);
      }
    } else {
      const lines = ids.length ? await db.query.saleLines.findMany({ where: inArray(schema.saleLines.saleId, ids) }) : [];
      const byId = new Map(keep.map((s) => [s.id, s]));
      // Total et nombre d'articles de chaque ticket entier (pour le panier moyen des tickets d'un article, d'un fournisseur…)
      for (const s of keep) ticketTotal.set(s.id, s.totalCents);
      for (const l of lines) ticketQte.set(l.saleId, (ticketQte.get(l.saleId) ?? 0) + l.quantity);
      for (const l of lines) {
        const p = l.productId ? c.prods.get(l.productId) : undefined;
        if (!filtreProduit(m, p, c)) continue;
        const s = byId.get(l.saleId)!;
        const cles = m.axes.map((a) => {
          if (a === "tva") return [formatVat(l.vatRate), String(l.vatRate).padStart(5, "0")] as [string, string];
          const sa = saleAxe(a, s);
          if (sa) return sa;
          const v = axeProduit(a, p, l.label, c);
          return [v, v] as [string, string];
        });
        const ht = Math.round(l.totalCents / (1 + l.vatRate / 10000));
        const cout = p?.costCents != null ? Math.round(p.costCents * l.quantity) : null;
        add(cles, { ca_ttc: l.totalCents, ca_ht: ht, tva: l.totalCents - ht, quantite: l.quantity, remises: l.discountCents, marge: cout === null ? 0 : ht - cout, _ht_coute: cout === null ? 0 : ht }, s.id);
      }
    }
  }

  // Mesures calculées
  const finish = (v: Record<string, number>, tickets: number, set?: Set<string>) => {
    v.tickets = tickets;
    if (set && tickets) {
      let tt = 0, tq = 0;
      for (const id of set) { tt += ticketTotal.get(id) ?? 0; tq += ticketQte.get(id) ?? 0; }
      v.panier_ticket = Math.round(tt / tickets);
      v.articles_ticket = Math.round((tq / tickets) * 100) / 100;
      v.qte_ticket = Math.round(((v.quantite ?? 0) / tickets) * 100) / 100;
    }
    v.panier = tickets ? Math.round((v.ca_ttc ?? 0) / tickets) : 0;
    v.taux_marque = v._ht_coute ? ((v.marge ?? 0) / v._ht_coute) * 100 : 0;
    v.part = total.ca_ttc ? ((v.ca_ttc ?? 0) / total.ca_ttc) * 100 : 0;
    if (m.source === "negoce") v.nb_factures = tickets;
    if (m.source === "achats") {
      v.nb_receptions = tickets;
      v.prix_moyen_achat = v.qte_achat ? Math.round((v.montant_achat ?? 0) / v.qte_achat) : 0;
      v.part_achat = total.montant_achat ? ((v.montant_achat ?? 0) / total.montant_achat) * 100 : 0;
    }
  };
  let lignes: Ligne[] = [...groups.values()].map((g) => { finish(g.v, g.tickets.size, g.tickets); return { cles: g.cles, ordre: g.ordre, v: g.v }; });
  finish(total, totalTickets.size, totalTickets);
  total.part = total.ca_ttc ? 100 : 0;
  if (m.source === "achats") total.part_achat = total.montant_achat ? 100 : 0;

  const tri = m.tri === "axe" || !MESURES.some((x) => x.key === m.tri) ? null : m.tri;
  const sign = m.sens === "asc" ? 1 : -1;
  lignes.sort((a, b) => (tri ? sign * ((a.v[tri] ?? 0) - (b.v[tri] ?? 0)) : 0) || a.ordre.join("|").localeCompare(b.ordre.join("|"), "fr", { numeric: true }));
  if (m.axes.length === 1) lignes.forEach((l, i) => (l.v.rang = i + 1));
  if (m.limite > 0 && m.axes.length === 1) lignes = lignes.slice(0, m.limite);
  total.rang = 0;

  // Tableau croisé : 2e axe en colonnes
  let cols: string[] | undefined;
  if (m.axes.length === 2) {
    const seen = new Map<string, string>();
    for (const l of lignes) seen.set(l.cles[1], l.ordre[1]);
    cols = [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1], "fr", { numeric: true })).map((x) => x[0]);
  }
  const nomsAxes = m.axes.map((a) => (a.startsWith("dim") ? c.dimNoms[Number(a.slice(3)) - 1] ?? AXES.find((x) => x.key === a)!.label : AXES.find((x) => x.key === a)?.label ?? a));
  return { lignes, total, cols, from, to, nomsAxes };
}
