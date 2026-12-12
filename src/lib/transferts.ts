import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { TenantSettings } from "./metiers";
import type { TransfertLine } from "@/db/schema";
import { etablissementsFor } from "./societe";

export const STATUTS_TR: Record<string, { label: string; bg: string; fg: string }> = {
  demande: { label: "Demandé", bg: "#e0e7ff", fg: "#3730a3" },
  emis: { label: "Émis, en transit", bg: "#fef3c7", fg: "#92400e" },
  recu: { label: "Reçu", bg: "#d1fae5", fg: "#047857" },
  ecart: { label: "Reçu avec écart", bg: "#fee2e2", fg: "#991b1b" },
  annule: { label: "Annulé", bg: "#f3f4f6", fg: "#6b7280" },
  refuse: { label: "Refusée", bg: "#fee2e2", fg: "#991b1b" },
};
/** Clé d'affichage du statut : une demande refusée est un transfert annulé avec un motif de refus. */
export const cleStatut = (t: { status: string; infos?: { refus?: string } | null }) => (t.status === "annule" && t.infos?.refus ? "refuse" : t.status);
export const refTr = (n: number) => "TR" + String(n).padStart(5, "0");

export type DepotInfo = { code: string; name: string; etablissement: string; etabName: string; central: boolean; visible: boolean; principal: boolean; ferme: boolean };

/** Dépôts de l'entreprise avec leur établissement. Le dépôt principal porte les ventes et les réceptions. */
export function depotsInfo(s: TenantSettings): DepotInfo[] {
  const { etablissements, depots } = etablissementsFor(s);
  const principal = (s.company?.depotPrincipal as string | undefined) || depots[0]?.code;
  return depots.map((d) => {
    const e = etablissements.find((x) => x.code === d.etablissement);
    return {
      code: d.code, name: d.name, etablissement: d.etablissement, etabName: e?.name ?? d.etablissement,
      central: e?.profile?.type === "Dépôt central", visible: e?.profile?.stockVisible !== "non", principal: d.code === principal, ferme: Boolean(e?.closed),
    };
  });
}
/** Dépôt qui porte les mouvements d'une pièce : le premier dépôt de l'établissement indiqué en en-tête, sinon le dépôt principal. */
export function depotDePiece(s: TenantSettings, etab?: string | null): string {
  const ds = depotsInfo(s);
  const prin = ds.find((d) => d.principal)?.code ?? ds[0]?.code ?? "D01";
  if (!etab) return prin;
  const siens = ds.filter((d) => d.etablissement === etab);
  return (siens.find((d) => d.principal) ?? siens[0])?.code ?? prin;
}
export const principalDe = (s: TenantSettings) => depotsInfo(s).find((d) => d.principal)?.code ?? "D01";

/** Quantités en transit (transferts émis non reçus), par article. */
async function enTransit(tenantId: string) {
  const rows = await db.select({ lines: schema.transferts.lines }).from(schema.transferts).where(and(eq(schema.transferts.tenantId, tenantId), eq(schema.transferts.status, "emis")));
  const m = new Map<string, number>();
  for (const r of rows) for (const l of r.lines) m.set(l.productId, (m.get(l.productId) ?? 0) + l.qty);
  return m;
}

/** Stock de chaque article dans chaque dépôt (+ « transit »). */
export async function stockParDepot(tenantId: string, s: TenantSettings, productIds?: string[]) {
  const principal = principalDe(s);
  const prods = await db.query.products.findMany({
    where: and(eq(schema.products.tenantId, tenantId), sql`${schema.products.stock} is not null`, productIds ? inArray(schema.products.id, productIds.length ? productIds : ["00000000-0000-0000-0000-000000000000"]) : undefined),
    columns: { id: true, stock: true },
  });
  const sd = await db.select().from(schema.stockDepots).where(eq(schema.stockDepots.tenantId, tenantId));
  const transit = await enTransit(tenantId);
  const out = new Map<string, Map<string, number>>();
  for (const p of prods) out.set(p.id, new Map());
  for (const r of sd) out.get(r.productId)?.set(r.depot, r.qty);
  for (const p of prods) {
    const m = out.get(p.id)!;
    const autres = [...m.entries()].filter(([d]) => d !== principal).reduce((a, [, q]) => a + q, 0);
    const t = transit.get(p.id) ?? 0;
    m.set(principal, Math.round(((p.stock ?? 0) - autres - t) * 1000) / 1000);
    if (t) m.set("transit", t);
  }
  return out;
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
/** Ajoute (ou retire) une quantité dans un dépôt secondaire ; le principal se déduit du stock total. */
export async function ajusterDepot(tx: Tx, tenantId: string, principal: string, productId: string, depot: string, delta: number) {
  if (!delta || depot === principal) return;
  await tx
    .insert(schema.stockDepots)
    .values({ tenantId, productId, depot, qty: delta })
    .onConflictDoUpdate({ target: [schema.stockDepots.tenantId, schema.stockDepots.productId, schema.stockDepots.depot], set: { qty: sql`round((${schema.stockDepots.qty} + ${delta})::numeric, 3)::float8` } });
}

export type FiltresTr = { from: string; to: string; vue?: string; etab?: string; statut?: string; q?: string };
/** Transferts émis (départ d'un établissement) ou reçus (arrivée), filtrés. */
export async function listeTransferts(tenantId: string, s: TenantSettings, f: FiltresTr) {
  const { betweenDays } = await import("./periode");
  const depots = depotsInfo(s);
  const rows = await db.query.transferts.findMany({
    where: and(eq(schema.transferts.tenantId, tenantId), betweenDays(schema.transferts.createdAt, f.from, f.to)),
    orderBy: (t, { desc }) => [desc(t.number)],
    limit: 2000,
  });
  const etabDe = (c: string) => depots.find((d) => d.code === c)?.etablissement ?? "";
  const q = (f.q ?? "").trim().toLowerCase();
  return rows
    .filter((t) => !f.etab || (f.vue === "recus" ? etabDe(t.depotTo) === f.etab : f.vue === "demandes" || f.vue === "emis" ? etabDe(t.depotFrom) === f.etab : etabDe(t.depotFrom) === f.etab || etabDe(t.depotTo) === f.etab))
    .filter((t) => f.vue !== "recus" || t.status !== "demande")
    .filter((t) => f.vue !== "demandes" || t.status === "demande")
    .filter((t) => !f.statut || cleStatut(t) === f.statut)
    .filter((t) => !q || refTr(t.number).toLowerCase().includes(q) || t.lines.some((l) => [l.name, l.sku ?? "", l.dimension].some((v) => v.toLowerCase().includes(q))))
    .map((t) => ({
      ...t, ref: refTr(t.number),
      qte: t.lines.reduce((a, l) => a + l.qty, 0),
      recu: t.status === "recu" || t.status === "ecart" ? t.lines.reduce((a, l) => a + (l.recu ?? l.qty), 0) : null,
      valeur: t.lines.reduce((a, l) => a + Math.round((t.status === "recu" || t.status === "ecart" ? l.recu ?? l.qty : l.qty) * (l.prixCents ?? 0)), 0),
    }));
}

// ---- Prix de transfert (prix de cession) et facturation ----
export type BasePrix = "achat" | "revient" | "vente";
export const BASES_PRIX: Record<BasePrix, string> = { achat: "Prix d'achat HT", revient: "Prix de revient HT", vente: "Prix de vente HT" };
export type ReglePrix = { etab: string; famille: string; base: BasePrix; coef: number; remise: number };
export type ReglagesTransferts = { facturation: boolean; tva: "article" | "exoneree"; defaut: { base: BasePrix; coef: number; remise: number }; regles: ReglePrix[] };

export function reglagesTransferts(s: TenantSettings): ReglagesTransferts {
  const r = (s.company?.transferts ?? {}) as Partial<ReglagesTransferts>;
  return {
    facturation: r.facturation === true,
    tva: r.tva === "exoneree" ? "exoneree" : "article",
    defaut: { base: r.defaut?.base ?? "achat", coef: r.defaut?.coef || 1, remise: r.defaut?.remise ?? 0 },
    regles: Array.isArray(r.regles) ? r.regles : [],
  };
}

type ProduitPrix = { costCents: number | null; priceCents: number; vatRate: number; categoryId: string | null; profile: Record<string, unknown> };
/** Règle applicable : la plus précise (établissement d'arrivée + famille, puis famille, puis établissement, puis défaut). */
export function regleDe(r: ReglagesTransferts, etabArrivee: string, famille: string | null) {
  const score = (x: ReglePrix) => (x.etab && x.etab !== etabArrivee) || (x.famille && x.famille !== famille) ? -1 : (x.etab ? 1 : 0) + (x.famille ? 2 : 0);
  const best = r.regles.map((x) => ({ x, s: score(x) })).filter((y) => y.s >= 0).sort((a, b) => b.s - a.s)[0];
  return best ? best.x : { etab: "", famille: "", ...r.defaut };
}
/** Prix de cession HT unitaire (centimes) d'un article. */
export function prixCession(r: ReglagesTransferts, p: ProduitPrix, etabArrivee: string) {
  const g = regleDe(r, etabArrivee, p.categoryId);
  const pa = p.costCents ?? 0;
  const base = g.base === "vente" ? Math.round(p.priceCents / (1 + p.vatRate / 10000)) : g.base === "revient" ? (typeof p.profile?.revientCents === "number" ? (p.profile.revientCents as number) : pa) : pa;
  return Math.round(base * (g.coef || 1) * (1 - (g.remise || 0) / 100));
}

/** Stock local d'un établissement : chaque article (par dimension) avec la quantité de chacun de ses dépôts et le total. */
export async function stockLocal(tenantId: string, s: TenantSettings, etab: string, f: { q?: string; dispo?: string; famille?: string }) {
  const depots = depotsInfo(s).filter((d) => d.etablissement === etab);
  const prods = await db.query.products.findMany({
    where: and(eq(schema.products.tenantId, tenantId), sql`${schema.products.stock} is not null`),
    columns: { id: true, name: true, sku: true, variant: true, costCents: true, parentId: true, categoryId: true },
    orderBy: (p, { asc }) => [asc(p.name)],
  });
  const cats = new Map((await db.query.categories.findMany({ where: eq(schema.categories.tenantId, tenantId) })).map((c) => [c.id, c.name]));
  const parents = new Set(prods.map((p) => p.parentId).filter(Boolean));
  const stocks = await stockParDepot(tenantId, s);
  const q = (f.q ?? "").trim().toLowerCase();
  const rows = prods
    .filter((p) => !parents.has(p.id) && (!f.famille || p.categoryId === f.famille))
    .map((p) => {
      const m = stocks.get(p.id) ?? new Map<string, number>();
      const parDepot = depots.map((d) => m.get(d.code) ?? 0);
      const total = Math.round(parDepot.reduce((a, x) => a + x, 0) * 1000) / 1000;
      return { id: p.id, code: p.sku ?? "", article: p.name, dimension: (p.variant?.values ?? []).join(" / "), famille: p.categoryId ? cats.get(p.categoryId) ?? "" : "", parDepot, total, valeurCents: Math.round(Math.max(0, total) * (p.costCents ?? 0)) };
    })
    .filter((r) => !q || [r.code, r.article, r.dimension].some((v) => v.toLowerCase().includes(q)))
    .filter((r) => f.dispo === "positif" ? r.total > 0 : f.dispo === "rupture" ? r.total <= 0 : f.dispo === "negatif" ? r.total < 0 : true);
  return { depots, rows };
}

// ---- Facturation groupée des transferts émis, avec un tarif appliqué à la sélection ----
export type ModeTarif = "regles" | "saisis" | "pv_remise" | "pa_remise" | "pa_marge" | "pr_marge";
export const MODES_TARIF: Record<ModeTarif, { label: string; pct?: string }> = {
  saisis: { label: "Prix de cession déjà sur les transferts" },
  regles: { label: "Règles de prix de cession" },
  pv_remise: { label: "Prix de vente HT avec remise", pct: "Remise %" },
  pa_remise: { label: "Prix d'achat HT avec remise", pct: "Remise %" },
  pa_marge: { label: "Prix d'achat HT avec marge", pct: "Marge %" },
  pr_marge: { label: "Prix de revient HT avec marge", pct: "Marge %" },
};
export const lireMode = (v?: string): ModeTarif => (v && v in MODES_TARIF ? (v as ModeTarif) : "saisis");

/** Prix unitaire HT (centimes) d'une ligne de transfert selon le tarif choisi. */
export function prixTarif(mode: ModeTarif, pct: number, r: ReglagesTransferts, p: ProduitPrix | undefined, actuel: number | undefined, etabArrivee: string) {
  if (mode === "saisis" || !p) return actuel ?? 0;
  if (mode === "regles") return prixCession(r, p, etabArrivee);
  const pa = p.costCents ?? 0;
  const pv = Math.round(p.priceCents / (1 + p.vatRate / 10000));
  const pr = typeof p.profile?.revientCents === "number" ? (p.profile.revientCents as number) : typeof p.profile?.dernierRevientCents === "number" ? (p.profile.dernierRevientCents as number) : pa;
  const x = pct || 0;
  if (mode === "pv_remise") return Math.max(0, Math.round(pv * (1 - x / 100)));
  if (mode === "pa_remise") return Math.max(0, Math.round(pa * (1 - x / 100)));
  if (mode === "pa_marge") return Math.round(pa * (1 + x / 100));
  return Math.round(pr * (1 + x / 100));
}
/** Transfert facturable : émis (en transit), reçu ou reçu avec écart, pas encore facturé. Quantité facturée = reçue si reçu, sinon envoyée. */
export const facturable = (t: { status: string; factureNumber: number | null }) => !t.factureNumber && ["emis", "recu", "ecart"].includes(t.status);
export const qteFacturee = (t: { status: string }, l: TransfertLine) => (t.status === "recu" || t.status === "ecart" ? l.recu ?? l.qty : l.qty);
export const refFt = (n: number) => "FT" + String(n).padStart(5, "0");

/** Calcule la facturation d'une sélection de transferts avec un tarif : une facture par établissement d'arrivée. */
export async function calculerFacturation(tenantId: string, s: TenantSettings, ids: string[], mode: ModeTarif, pct: number) {
  if (!ids.length) return [];
  const r = reglagesTransferts(s);
  const depots = depotsInfo(s);
  const rows = (await db.query.transferts.findMany({ where: and(eq(schema.transferts.tenantId, tenantId), inArray(schema.transferts.id, ids)), orderBy: (t, { asc }) => [asc(t.number)] })).filter(facturable);
  const pids = [...new Set(rows.flatMap((t) => t.lines.map((l) => l.productId)))];
  const prods = pids.length ? await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenantId), inArray(schema.products.id, pids)) }) : [];
  const pm = new Map(prods.map((p) => [p.id, p]));
  const groupes = new Map<string, { etab: string; etabName: string; transferts: { t: (typeof rows)[number]; lignes: (TransfertLine & { q: number; prix: number; ht: number; tva: number })[]; ht: number }[]; ht: number; tva: number }>();
  for (const t of rows) {
    const arr = depots.find((d) => d.code === t.depotTo);
    const etab = arr?.etablissement ?? t.depotTo;
    const g = groupes.get(etab) ?? { etab, etabName: arr?.etabName ?? etab, transferts: [], ht: 0, tva: 0 };
    const lignes = t.lines.map((l) => {
      const p = pm.get(l.productId);
      const prix = prixTarif(mode, pct, r, p as never, l.prixCents, etab);
      const q = qteFacturee(t, l);
      const ht = Math.round(q * prix);
      const taux = r.tva === "exoneree" ? 0 : l.vatRate ?? p?.vatRate ?? 0;
      return { ...l, vatRate: taux, q, prix, ht, tva: Math.round((ht * taux) / 10000) };
    });
    const ht = lignes.reduce((a, l) => a + l.ht, 0);
    g.transferts.push({ t, lignes, ht });
    g.ht += ht; g.tva += lignes.reduce((a, l) => a + l.tva, 0);
    groupes.set(etab, g);
  }
  return [...groupes.values()];
}
