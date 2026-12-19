import { debutDuJour, FUSEAU } from "@/lib/fuseau";
import { delaisFournisseurs } from "@/lib/delai-fournisseur";
import { etablissementDeCaisse } from "./depots-caisse";
import { refPieceFf, signeFf } from "@/lib/factures-fournisseurs";
// Prévisionnel (GYL, 9 déc. 2026) : objectifs, charges, scénarios, saisonnalité, réalisé, résultat, point mort,
// trésorerie prévisionnelle et alertes d'écart. Paramétrage dans Paramètres › Prévisionnel, affichage dans Statistics.
import { and, eq, gte, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import type { TenantSettings } from "./metiers";
import { caissesFor } from "./metiers";
import { depotsInfo } from "./transferts";
import { etablissementsFor } from "./societe";
import { fournisseurDe, onOrder, prixAchatChez } from "./achats";

export const MOIS = ["Janv.", "Févr.", "Mars", "Avr.", "Mai", "Juin", "Juil.", "Août", "Sept.", "Oct.", "Nov.", "Déc."];
export const MOIS_LONG = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
export type Serie = number[]; // 12 valeurs (centimes, ou nombre)
export const zero = (): Serie => Array(12).fill(0);
export const somme = (s: Serie) => s.reduce((a, b) => a + (b || 0), 0);
export const plus = (a: Serie, b: Serie) => a.map((x, i) => (x || 0) + (b[i] || 0));

export type Scenario = string; // prudent | realiste | optimiste | scénario personnalisé (s_…)
export const SCENARIOS: { key: Scenario; label: string }[] = [
  { key: "prudent", label: "Prudent" },
  { key: "realiste", label: "Réaliste" },
  { key: "optimiste", label: "Optimiste" },
];
/** Scénario personnalisé (GYL : « comparer plusieurs scénarios ») : part d'un scénario de base, avec ses hypothèses. */
export type ScenarioPerso = {
  key: string; label: string; base: string; coefCa: number; coefAchats: number; coefCharges: number;
  categorie: string; coefCategorie: number; suppLibelle: string; suppCategorie: string; suppCents: number; suppDebut: string; note: string;
};
export function scenariosPerso(s: TenantSettings): ScenarioPerso[] {
  return ((s.company?.previsionnelScenarios ?? []) as ScenarioPerso[]).filter((x) => x && x.key && x.label);
}
/** Tous les scénarios : les trois de base puis les personnalisés. */
export function scenariosDe(s: TenantSettings): { key: string; label: string; perso?: ScenarioPerso }[] {
  return [...SCENARIOS, ...scenariosPerso(s).map((p) => ({ key: p.key, label: p.label, perso: p }))];
}
export const libScenario = (s: TenantSettings, k: string) => scenariosDe(s).find((x) => x.key === k)?.label ?? k;
export const estScenario = (sc: string | undefined, s?: TenantSettings): sc is Scenario =>
  sc === "prudent" || sc === "realiste" || sc === "optimiste" || (!!sc && !!s && scenariosPerso(s).some((p) => p.key === sc));

/** Indicateurs objectivables. « stock » est un niveau (fin de mois), pas un cumul. */
export const INDICATEURS = [
  { key: "ca_ht", label: "Chiffre d'affaires HT", unite: "eur", aide: "Caisse + factures négoce − avoirs" },
  { key: "marge", label: "Marge brute", unite: "eur", aide: "CA HT − coût d'achat des articles vendus" },
  { key: "tickets", label: "Nombre de ventes", unite: "nb", aide: "Tickets de caisse et factures" },
  { key: "achats_ht", label: "Achats HT", unite: "eur", aide: "Réceptions fournisseurs" },
  { key: "stock", label: "Valeur du stock fin de mois", unite: "eur", aide: "Au prix d'achat", niveau: true },
  { key: "encaissements", label: "Encaissements TTC", unite: "eur", aide: "Règlements de caisse et factures réglées" },
] as const;
export type Indic = (typeof INDICATEURS)[number]["key"];
export const INDIC_AXE: Record<string, Indic[]> = { global: ["ca_ht", "marge", "tickets", "achats_ht", "stock", "encaissements"], famille: ["ca_ht", "marge"], vendeur: ["ca_ht", "tickets"] };
export const libIndic = (k: string) => INDICATEURS.find((i) => i.key === k)?.label ?? k;
export const estNiveau = (k: string) => k === "stock";
export const total = (k: string, s: Serie) => (estNiveau(k) ? [...s].reverse().find((x) => x) ?? 0 : somme(s));

export const CATEGORIES_CHARGES = [
  "Loyer et charges locatives", "Salaires", "Charges sociales", "Énergie et eau", "Assurances", "Honoraires (comptable, avocat)",
  "Télécom et informatique", "Publicité et marketing", "Transport et déplacements", "Entretien et réparations", "Fournitures",
  "Frais bancaires et commissions", "Impôts et taxes", "Remboursement d'emprunts", "Commissions sur ventes", "Autres charges",
];
export const PERIODICITES: Record<string, { label: string; pas: number }> = {
  mensuel: { label: "Mensuelle", pas: 1 }, trimestriel: { label: "Trimestrielle", pas: 3 }, semestriel: { label: "Semestrielle", pas: 6 },
  annuel: { label: "Annuelle", pas: 12 }, ponctuel: { label: "Ponctuelle", pas: 0 },
};
/** Charges types proposées à la création (montants à compléter). */
export const CHARGES_TYPES: { libelle: string; categorie: string; nature: "fixe" | "variable"; pct?: number; periodicite?: string; tvaRate?: number }[] = [
  { libelle: "Loyer", categorie: "Loyer et charges locatives", nature: "fixe", tvaRate: 2000 },
  { libelle: "Salaires bruts", categorie: "Salaires", nature: "fixe" },
  { libelle: "Charges sociales patronales", categorie: "Charges sociales", nature: "fixe" },
  { libelle: "Électricité", categorie: "Énergie et eau", nature: "fixe", tvaRate: 2000 },
  { libelle: "Assurance multirisque", categorie: "Assurances", nature: "fixe", periodicite: "annuel" },
  { libelle: "Expert-comptable", categorie: "Honoraires (comptable, avocat)", nature: "fixe", tvaRate: 2000 },
  { libelle: "Téléphone et internet", categorie: "Télécom et informatique", nature: "fixe", tvaRate: 2000 },
  { libelle: "Logiciel de caisse", categorie: "Télécom et informatique", nature: "fixe", tvaRate: 2000 },
  { libelle: "Publicité", categorie: "Publicité et marketing", nature: "fixe", tvaRate: 2000 },
  { libelle: "Frais bancaires", categorie: "Frais bancaires et commissions", nature: "fixe" },
  { libelle: "Commissions carte bancaire", categorie: "Frais bancaires et commissions", nature: "variable", pct: 0.8 },
  { libelle: "Cotisation foncière (CFE)", categorie: "Impôts et taxes", nature: "fixe", periodicite: "annuel" },
  { libelle: "Remboursement d'emprunt", categorie: "Remboursement d'emprunts", nature: "fixe" },
];

export type ConfigPrev = {
  coefPrudent: number; coefOptimiste: number; seuilAlerte: number; tresoInitialeCents: number;
  tvaVentes: number; tvaAchats: number; delaiFournisseurs: number; couverture: number; delaiClientsNegoce: number;
};
export function configPrev(s: TenantSettings): ConfigPrev {
  const c = (s.company?.previsionnel ?? {}) as Partial<ConfigPrev>;
  return {
    coefPrudent: c.coefPrudent ?? -10, coefOptimiste: c.coefOptimiste ?? 10, seuilAlerte: c.seuilAlerte ?? 10, tresoInitialeCents: c.tresoInitialeCents ?? 0,
    tvaVentes: c.tvaVentes ?? 2000, tvaAchats: c.tvaAchats ?? 2000, delaiFournisseurs: c.delaiFournisseurs ?? 30, couverture: c.couverture ?? 30, delaiClientsNegoce: c.delaiClientsNegoce ?? 30,
  };
}

/** Établissements (codes et noms) ; le premier est celui du dépôt principal (négoce, réceptions, stock). */
export function etabsDe(s: TenantSettings) {
  const { etablissements } = etablissementsFor(s);
  const principal = depotsInfo(s).find((d) => d.principal)?.etablissement ?? etablissements[0]?.code ?? "E01";
  const list = etablissements.filter((e) => !e.closed).map((e) => ({ code: e.code, name: e.name }));
  return { list, principal, nom: (c: string) => (c ? list.find((e) => e.code === c)?.name ?? c : "Consolidé (tous)") };
}

const jourParis = (d: Date) => d.toLocaleDateString("fr-CA", { timeZone: FUSEAU });
const moisDe = (d: Date | string, annee: number) => {
  const j = typeof d === "string" ? d : jourParis(d);
  return Number(j.slice(0, 4)) === annee ? Number(j.slice(5, 7)) - 1 : -1;
};
export const moisCle = (annee: number, m: number) => `${annee}-${String(m + 1).padStart(2, "0")}`;
/** Mois écoulés de l'année (le mois en cours compte, au prorata dans les alertes). */
export function moisEcoules(annee: number) {
  const auj = jourParis(new Date());
  const a = Number(auj.slice(0, 4));
  if (annee < a) return 12;
  if (annee > a) return 0;
  return Number(auj.slice(5, 7));
}
/** Part du mois en cours déjà écoulée (pour comparer à un objectif mensuel). */
export function prorataMoisCourant(annee: number) {
  const auj = jourParis(new Date());
  if (Number(auj.slice(0, 4)) !== annee) return 1;
  const j = Number(auj.slice(8, 10));
  const n = new Date(Date.UTC(annee, Number(auj.slice(5, 7)), 0)).getUTCDate();
  return j / n;
}

// ---------- Réalisé ----------
export type Reel = {
  etab: Map<string, Record<string, Serie>>; // indicateurs + tva_collectee, achats_ttc, decaiss_fourn
  familles: Map<string, Map<string, Record<string, Serie>>>;
  vendeurs: Map<string, Map<string, Record<string, Serie>>>;
  semaines: Map<string, number[]>; // CA HT par semaine ISO (index 1..53)
  articles: Map<string, number>; // quantités vendues sur 90 jours (réassort)
};
const vide = () => ({ ca_ht: zero(), marge: zero(), tickets: zero(), achats_ht: zero(), stock: zero(), encaissements: zero(), tva_collectee: zero(), achats_ttc: zero(), decaiss_fourn: zero() } as Record<string, Serie>);

export function semaineIso(d: Date): { an: number; s: number } {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  t.setUTCDate(t.getUTCDate() + 3 - ((t.getUTCDay() + 6) % 7));
  const y1 = new Date(Date.UTC(t.getUTCFullYear(), 0, 4));
  return { an: t.getUTCFullYear(), s: 1 + Math.round(((t.getTime() - y1.getTime()) / 86400000 - 3 + ((y1.getUTCDay() + 6) % 7)) / 7) };
}

/** Réalisé d'une année, par établissement, famille et vendeur. */
export async function realise(t: { id: string; settings: TenantSettings }, annee: number): Promise<Reel> {
  const cfg = configPrev(t.settings);
  const { principal } = etabsDe(t.settings);
  const depots = depotsInfo(t.settings);
  const caisses = caissesFor(t.settings);
  const etabCaisse = new Map(caisses.map((c) => [c.code, etablissementDeCaisse(t.settings, c) ?? principal]));
  const etabLabel = new Map(caisses.map((c) => [c.label, etabCaisse.get(c.code)!]));
  const debut = new Date(Date.UTC(annee, 0, 1) - 86400000);
  const fin = new Date(Date.UTC(annee + 1, 0, 2));
  const il90 = new Date(Date.now() - 90 * 86400000);
  const [prods, users, days, sales, docs, recs, ffs, mvts] = await Promise.all([
    db.query.products.findMany({ where: eq(schema.products.tenantId, t.id), columns: { id: true, parentId: true, costCents: true, stock: true, profile: true } }),
    db.query.users.findMany({ where: eq(schema.users.tenantId, t.id), columns: { id: true, name: true } }),
    db.query.days.findMany({ where: eq(schema.days.tenantId, t.id), columns: { id: true, caisseCode: true } }),
    db.query.sales.findMany({ where: and(eq(schema.sales.tenantId, t.id), gte(schema.sales.createdAt, debut < il90 ? debut : il90)) }),
    db.query.salesDocs.findMany({ where: and(eq(schema.salesDocs.tenantId, t.id), inArray(schema.salesDocs.type, ["facture", "avoir", "avoir_stock"])) }),
    db.query.receptions.findMany({ where: and(eq(schema.receptions.tenantId, t.id), gte(schema.receptions.createdAt, new Date(debut.getTime() - 120 * 86400000))) }),
    db.query.facturesFournisseurs.findMany({ where: eq(schema.facturesFournisseurs.tenantId, t.id) }),
    db.query.stockMovements.findMany({ where: and(eq(schema.stockMovements.tenantId, t.id), gte(schema.stockMovements.createdAt, debut)), columns: { productId: true, quantity: true, createdAt: true } }),
  ]);
  const pm = new Map(prods.map((p) => [p.id, p]));
  const famille = (id: string | null | undefined) => {
    const p = id ? pm.get(id) : undefined;
    const par = p?.parentId ? pm.get(p.parentId) : undefined;
    const v = (p?.profile as Record<string, unknown> | undefined)?.famille ?? (par?.profile as Record<string, unknown> | undefined)?.famille;
    return typeof v === "string" && v.trim() ? v.trim() : "(sans famille)";
  };
  const uName = new Map(users.map((u) => [u.id, u.name]));
  const dayEtab = new Map(days.map((d) => [d.id, etabCaisse.get(d.caisseCode) ?? principal]));
  const R: Reel = { etab: new Map(), familles: new Map(), vendeurs: new Map(), semaines: new Map(), articles: new Map() };
  const E = (e: string) => { let x = R.etab.get(e); if (!x) { x = vide(); R.etab.set(e, x); } return x; };
  const sous = (m: Map<string, Map<string, Record<string, Serie>>>, e: string, k: string) => {
    let a = m.get(e); if (!a) { a = new Map(); m.set(e, a); }
    let b = a.get(k); if (!b) { b = { ca_ht: zero(), marge: zero(), tickets: zero() }; a.set(k, b); }
    return b;
  };
  const sem = (e: string, d: Date, v: number) => { const w = semaineIso(d); if (w.an !== annee) return; let a = R.semaines.get(e); if (!a) { a = Array(54).fill(0); R.semaines.set(e, a); } a[w.s] += v; };

  // Caisse : lignes de vente et règlements
  const ids = sales.map((s) => s.id);
  const [lines, pays] = ids.length
    ? await Promise.all([db.query.saleLines.findMany({ where: inArray(schema.saleLines.saleId, ids) }), db.query.payments.findMany({ where: inArray(schema.payments.saleId, ids) })])
    : [[], []];
  const parVente = new Map<string, typeof lines>();
  for (const l of lines) parVente.set(l.saleId, [...(parVente.get(l.saleId) ?? []), l]);
  const saleById = new Map(sales.map((s) => [s.id, s]));
  for (const s of sales) {
    const e = (s.dayId && dayEtab.get(s.dayId)) || etabLabel.get(s.extra?.caisse ?? "") || principal;
    if (s.createdAt >= il90) for (const l of parVente.get(s.id) ?? []) if (l.productId) R.articles.set(l.productId, (R.articles.get(l.productId) ?? 0) + l.quantity);
    const m = moisDe(s.createdAt, annee);
    if (m < 0) continue;
    const x = E(e);
    const vend = uName.get(s.userId ?? "") ?? "(inconnu)";
    const v = sous(R.vendeurs, e, vend);
    const sg = s.cancelsSaleId ? -1 : 1;
    x.tickets[m] += sg; v.tickets[m] += sg;
    for (const l of parVente.get(s.id) ?? []) {
      const ht = Math.round(l.totalCents / (1 + l.vatRate / 10000));
      const p = l.productId ? pm.get(l.productId) : undefined;
      const marge = p?.costCents != null ? ht - Math.round(p.costCents * l.quantity) : 0;
      x.ca_ht[m] += ht; x.marge[m] += marge; x.tva_collectee[m] += l.totalCents - ht;
      v.ca_ht[m] += ht;
      const f = sous(R.familles, e, famille(l.productId));
      f.ca_ht[m] += ht; f.marge[m] += marge;
      sem(e, s.createdAt, ht);
    }
  }
  for (const p of pays) {
    const s = saleById.get(p.saleId)!;
    const m = moisDe(s.createdAt, annee);
    if (m < 0) continue;
    E((s.dayId && dayEtab.get(s.dayId)) || principal).encaissements[m] += p.amountCents;
  }
  // Négoce : factures et avoirs à leur date ; encaissement à la date de règlement.
  for (const d of docs) {
    const sg = d.type === "avoir" || d.type === "avoir_stock" ? -1 : 1;
    const x = E(principal);
    const m = moisDe(d.date, annee);
    if (m >= 0) {
      if (d.type === "facture") x.tickets[m] += 1;
      for (const l of d.lines) {
        if (!l.productId) continue;
        const ht = Math.round(l.qty * l.priceCents * (1 - (l.remisePct || 0) / 100));
        const p = pm.get(l.productId);
        const marge = p?.costCents != null ? ht - Math.round(p.costCents * l.qty) : 0;
        x.ca_ht[m] += sg * ht; x.marge[m] += sg * marge; x.tva_collectee[m] += sg * Math.round((ht * l.vatRate) / 10000);
        const f = sous(R.familles, principal, famille(l.productId));
        f.ca_ht[m] += sg * ht; f.marge[m] += sg * marge;
        sem(principal, new Date(d.date + "T12:00:00Z"), sg * ht);
      }
    }
    if (d.paidAt && (d.status === "reglee" || d.status === "rembourse")) {
      const mp = moisDe(d.paidAt, annee);
      if (mp >= 0) x.encaissements[mp] += sg * d.totalTtcCents;
    }
  }
  // Achats : réceptions ; décaissements = factures fournisseurs payées + réceptions non facturées (délai fournisseurs).
  const decal = Math.round(cfg.delaiFournisseurs / 30);
  for (const r of recs) {
    const ht = r.lines.reduce((a, l) => a + Math.round(l.qty * (l.unitCostCents ?? 0)), 0);
    const nonFact = r.lines.reduce((a, l) => a + Math.round(Math.max(0, l.qty - (l.facture ?? 0)) * (l.unitCostCents ?? 0)), 0);
    const x = E(principal);
    const m = moisDe(r.createdAt, annee);
    if (m >= 0) { x.achats_ht[m] += ht; x.achats_ttc[m] += Math.round(ht * (1 + cfg.tvaAchats / 10000)); }
    const j = jourParis(r.createdAt);
    const mm = (Number(j.slice(0, 4)) - annee) * 12 + Number(j.slice(5, 7)) - 1 + decal;
    if (mm >= 0 && mm < 12 && nonFact) x.decaiss_fourn[mm] += Math.round(nonFact * (1 + cfg.tvaAchats / 10000));
  }
  for (const f of ffs.filter((x) => x.type !== "retour")) { // un retour fournisseur n'a pas de montant à payer : seul son avoir compte
    if (f.status !== "payee") continue;
    const m = moisDe(f.paidAt ?? new Date(f.date + "T12:00:00Z"), annee);
    if (m >= 0) E(principal).decaiss_fourn[m] += (f.type === "facture" ? 1 : -1) * f.totalTtcCents;
  }
  // Stock en fin de mois (au prix d'achat) : stock actuel − mouvements postérieurs à la fin du mois.
  const fins = Array.from({ length: 12 }, (_, m) => new Date(debutDuJour(new Date(Date.UTC(annee, m + 1, 1)).toISOString().slice(0, 10)).getTime() - 1));
  const ecoules = moisEcoules(annee);
  const cout = new Map(prods.map((p) => [p.id, p.costCents ?? 0]));
  const enfants = new Set(prods.filter((p) => p.parentId).map((p) => p.parentId!));
  const valeurActuelle = prods.filter((p) => p.stock !== null && !enfants.has(p.id)).reduce((a, p) => a + Math.max(0, p.stock ?? 0) * (p.costCents ?? 0), 0);
  for (let m = 0; m < ecoules; m++) {
    let delta = 0;
    for (const mv of mvts) if (mv.createdAt > fins[m]) delta += mv.quantity * (cout.get(mv.productId) ?? 0);
    E(principal).stock[m] = Math.max(0, Math.round(valeurActuelle - delta));
  }
  return R;
}

/** Série d'un indicateur réalisé, pour un établissement ou consolidée (etab = ""). */
export function serieReel(R: Reel, indic: string, etab: string): Serie {
  if (etab) return R.etab.get(etab)?.[indic] ?? zero();
  let s = zero();
  for (const x of R.etab.values()) s = plus(s, x[indic] ?? zero());
  return s;
}
export function sousReel(R: Reel, axe: "famille" | "vendeur", etab: string) {
  const src = axe === "famille" ? R.familles : R.vendeurs;
  const out = new Map<string, Record<string, Serie>>();
  for (const [e, m] of src) {
    if (etab && e !== etab) continue;
    for (const [k, v] of m) {
      const o = out.get(k) ?? { ca_ht: zero(), marge: zero(), tickets: zero() };
      for (const i of Object.keys(v)) o[i] = plus(o[i], v[i]);
      out.set(k, o);
    }
  }
  return out;
}

// ---------- Objectifs ----------
export type Budgets = Map<string, Serie>; // clé « axe|cle|indicateur »
export async function lireBudgets(tenantId: string, annee: number, scenario: Scenario, etab: string, cfg: ConfigPrev, settings?: TenantSettings): Promise<{ b: Budgets; derive: boolean; base?: string }> {
  const rows = await db.query.budgets.findMany({ where: and(eq(schema.budgets.tenantId, tenantId), eq(schema.budgets.annee, annee)) });
  const filtre = (sc: string) => rows.filter((r) => r.scenario === sc && (!etab || r.etablissement === etab));
  const perso = settings ? scenariosPerso(settings) : [];
  // Remonte la chaîne des scénarios de base jusqu'à trouver des objectifs saisis ; les coefficients se cumulent.
  let sc = scenario;
  const coefs: Record<string, number> = {};
  const facteur = (k: string, x: number) => (coefs[k] = (coefs[k] ?? 1) * x);
  let src = filtre(sc);
  let derive = false;
  const vus = new Set<string>();
  while (!src.length && sc !== "realiste" && !vus.has(sc)) {
    vus.add(sc);
    const p = perso.find((x) => x.key === sc);
    if (p) {
      facteur("*", 1 + (p.coefCa || 0) / 100);
      facteur("achats_ht", (1 + (p.coefAchats ?? p.coefCa ?? 0) / 100) / (1 + (p.coefCa || 0) / 100));
      sc = p.base || "realiste";
    } else {
      facteur("*", 1 + (sc === "prudent" ? cfg.coefPrudent : cfg.coefOptimiste) / 100);
      sc = "realiste";
    }
    src = filtre(sc);
    derive = src.length > 0;
  }
  const b: Budgets = new Map();
  for (const r of src) {
    const k = `${r.axe}|${r.cle}|${r.indicateur}`;
    const c = derive ? (coefs["*"] ?? 1) * (coefs[r.indicateur] ?? 1) : 1;
    const v = Array.from({ length: 12 }, (_, i) => Math.round((r.mois[i] ?? 0) * c));
    b.set(k, plus(b.get(k) ?? zero(), v));
  }
  return { b, derive, base: derive ? sc : undefined };
}
/** Charges du scénario : % sur les charges fixes, % sur une catégorie, charge supplémentaire à partir d'un mois. */
export function chargesScenario(charges: Charge[], s: TenantSettings, scenario: string): Charge[] {
  const chaine: ScenarioPerso[] = [];
  const perso = scenariosPerso(s);
  let k = scenario;
  const vus = new Set<string>();
  while (!vus.has(k)) { vus.add(k); const p = perso.find((x) => x.key === k); if (!p) break; chaine.push(p); k = p.base; }
  if (!chaine.length) return charges;
  let out = charges.map((c) => ({ ...c }));
  for (const p of chaine) {
    out = out.map((c) => {
      if (c.nature !== "fixe") return c;
      let m = c.montantCents * (1 + (p.coefCharges || 0) / 100);
      if (p.categorie && c.categorie === p.categorie) m *= 1 + (p.coefCategorie || 0) / 100;
      return { ...c, montantCents: Math.round(m) };
    });
    if (p.suppCents) out.push({ id: `supp-${p.key}`, tenantId: "", libelle: p.suppLibelle || `Charge du scénario ${p.label}`, categorie: p.suppCategorie || "Autres charges", nature: "fixe", montantCents: p.suppCents, pct: 0, periodicite: "mensuel", moisDebut: p.suppDebut || null, moisFin: null, tvaRate: 0, etablissement: "", actif: true, note: null, createdAt: new Date() });
  }
  return out;
}
export const obj = (b: Budgets, indic: string, axe = "global", cle = "") => b.get(`${axe}|${cle}|${indic}`) ?? zero();
export const aDesObjectifs = (b: Budgets, indic: string) => somme(obj(b, indic)) !== 0;

/** Saisonnalité : poids mensuels tirés d'un historique ; linéaire (au nombre de jours) s'il est trop pauvre. */
export function saisonnalite(hist: Serie, annee: number): number[] {
  const jours = Array.from({ length: 12 }, (_, m) => new Date(Date.UTC(annee, m + 1, 0)).getUTCDate());
  const pleins = hist.filter((x) => x > 0).length;
  if (pleins < 6) return jours.map((j) => j / 365);
  const moy = somme(hist) / pleins;
  const base = hist.map((x) => (x > 0 ? x : moy));
  const t = somme(base);
  return base.map((x) => x / t);
}
/** Historique « de base » pour un indicateur : année N-1, complétée des 12 derniers mois et de la moyenne des mois connus. */
export function baseHistorique(n1: Serie, n: Serie, indic: string, annee: number): Serie {
  const ecoules = moisEcoules(annee);
  const pr = prorataMoisCourant(annee);
  // Mois en cours : extrapolé au mois entier (niveau de stock : tel quel).
  const s = n1.map((x, m) => (x ? x : m < ecoules - 1 ? n[m] : m === ecoules - 1 && n[m] ? Math.round(estNiveau(indic) ? n[m] : n[m] / Math.max(0.1, pr)) : 0));
  const connus = s.filter((x) => x);
  if (!connus.length) return zero();
  const moy = connus.reduce((a, b) => a + b, 0) / connus.length;
  return s.map((x) => (x ? x : Math.round(moy)));
}

// ---------- Charges ----------
export type Charge = typeof schema.charges.$inferSelect;
export function actifMois(c: Charge, annee: number, m: number) {
  const k = moisCle(annee, m);
  if (c.moisDebut && k < c.moisDebut) return false;
  if (c.moisFin && k > c.moisFin) return false;
  return true;
}
/** Montant HT prévu d'une charge sur un mois (variable : % du CA HT du mois). */
export function chargePrevue(c: Charge, annee: number, m: number, caHt: number) {
  if (!c.actif || !actifMois(c, annee, m)) return 0;
  if (c.nature === "variable") return Math.round((caHt * (c.pct || 0)) / 100);
  const p = PERIODICITES[c.periodicite] ?? PERIODICITES.mensuel;
  const d = c.moisDebut ? (Number(c.moisDebut.slice(0, 4)) - annee) * 12 + Number(c.moisDebut.slice(5, 7)) - 1 : 0;
  if (p.pas === 0) return m === d ? c.montantCents : 0;
  return (((m - d) % p.pas) + p.pas) % p.pas === 0 ? c.montantCents : 0;
}
export async function lireCharges(tenantId: string, annee: number) {
  const [list, reels] = await Promise.all([
    db.query.charges.findMany({ where: eq(schema.charges.tenantId, tenantId) }),
    db.query.chargesReelles.findMany({ where: eq(schema.chargesReelles.tenantId, tenantId) }),
  ]);
  const reel = new Map<string, number>();
  for (const r of reels) if (r.mois.startsWith(`${annee}-`)) reel.set(`${r.chargeId}|${r.mois}`, r.montantCents);
  list.sort((a, b) => CATEGORIES_CHARGES.indexOf(a.categorie) - CATEGORIES_CHARGES.indexOf(b.categorie) || a.libelle.localeCompare(b.libelle, "fr"));
  return { list, reel };
}

// ---------- Résultat, point mort, trésorerie ----------
export type Bilan = {
  ca: Serie; marge: Serie; achatsVendus: Serie; fixes: Serie; variables: Serie; parCategorie: Map<string, Serie>; resultat: Serie;
  chargesTtc: Serie; nonPointees: number;
};
/** Compte de résultat mensuel. mode « prevu » : objectifs ; « reel » : réalisé (charges saisies, sinon prévues). */
export function bilan(mode: "prevu" | "reel", ca: Serie, marge: Serie, charges: Charge[], reel: Map<string, number>, annee: number, etab: string, ecoules = 12): Bilan {
  const fixes = zero(), variables = zero(), chargesTtc = zero();
  const parCategorie = new Map<string, Serie>();
  let nonPointees = 0;
  for (const c of charges) {
    if (etab && c.etablissement && c.etablissement !== etab) continue;
    if (etab && !c.etablissement) continue; // charges communes : seulement en consolidé
    const s = parCategorie.get(c.categorie) ?? zero();
    for (let m = 0; m < 12; m++) {
      const prevu = chargePrevue(c, annee, m, ca[m]);
      let v = prevu;
      if (mode === "reel") {
        if (m >= ecoules) { v = 0; } else {
          const r = reel.get(`${c.id}|${moisCle(annee, m)}`);
          if (r !== undefined) v = r; else if (prevu) nonPointees++;
        }
      }
      s[m] += v;
      (c.nature === "variable" ? variables : fixes)[m] += v;
      chargesTtc[m] += Math.round(v * (1 + c.tvaRate / 10000));
    }
    parCategorie.set(c.categorie, s);
  }
  const achatsVendus = ca.map((x, i) => x - marge[i]);
  const resultat = marge.map((x, i) => x - fixes[i] - variables[i]);
  return { ca, marge, achatsVendus, fixes, variables, parCategorie, resultat, chargesTtc, nonPointees };
}
/** Seuil de rentabilité annuel et mois où il est atteint (cumul de marge sur coûts variables ≥ charges fixes). */
export function pointMort(b: Bilan, annee: number) {
  const ca = somme(b.ca), mcv = somme(b.marge) - somme(b.variables), fixes = somme(b.fixes);
  const taux = ca ? mcv / ca : 0;
  const seuil = taux > 0 ? Math.round(fixes / taux) : null;
  let cumul = 0, date: string | null = null;
  if (seuil !== null) {
    for (let m = 0; m < 12 && !date; m++) {
      const avant = cumul;
      cumul += b.ca[m];
      if (cumul >= seuil && b.ca[m] > 0) {
        const j = Math.max(1, Math.ceil(((seuil - avant) / b.ca[m]) * new Date(Date.UTC(annee, m + 1, 0)).getUTCDate()));
        date = `${j} ${MOIS_LONG[m]} ${annee}`;
      }
    }
  }
  return { seuil, taux: taux * 100, date, margeSecurite: seuil !== null ? ca - seuil : null, fixes };
}

export type Treso = { debut: Serie; encaissements: Serie; achats: Serie; engages: Serie; charges: Serie; tva: Serie; fin: Serie; decaissements: Serie };
/**
 * Plan de trésorerie : mois écoulés = réel (règlements, factures payées, charges pointées), mois à venir = prévu
 * (CA objectif TTC, achats objectifs TTC décalés du délai fournisseurs, charges TTC, TVA à reverser le mois suivant).
 */
export function tresorerie(cfg: ConfigPrev, annee: number, ecoules: number, reel: { enc: Serie; fourn: Serie; charges: Serie; tvaCol: Serie; achatsTtc: Serie }, prevu: { ca: Serie; achats: Serie; charges: Serie; chargesHt: Serie; engages?: Serie }, initial: number): Treso {
  const t: Treso = { debut: zero(), encaissements: zero(), achats: zero(), engages: prevu.engages ?? zero(), charges: zero(), tva: zero(), fin: zero(), decaissements: zero() };
  const decal = Math.round(cfg.delaiFournisseurs / 30);
  const tvaCol = (m: number) => (m < ecoules ? reel.tvaCol[m] : Math.round((prevu.ca[m] * cfg.tvaVentes) / 10000));
  const tvaDed = (m: number) => (m < ecoules ? reel.achatsTtc[m] - Math.round(reel.achatsTtc[m] / (1 + cfg.tvaAchats / 10000)) : Math.round((prevu.achats[m] * cfg.tvaAchats) / 10000)) + Math.round(prevu.charges[m] - prevu.chargesHt[m]);
  let solde = initial;
  for (let m = 0; m < 12; m++) {
    t.debut[m] = solde;
    if (m < ecoules) {
      t.encaissements[m] = reel.enc[m];
      // Mois en cours : payé + pièces d'achat qui arrivent à échéance (retards compris).
      t.achats[m] = reel.fourn[m] + (m === ecoules - 1 ? t.engages[m] : 0);
      t.charges[m] = reel.charges[m];
    } else {
      t.encaissements[m] = Math.round(prevu.ca[m] * (1 + cfg.tvaVentes / 10000));
      const src = m - decal;
      // Le plus fort entre les pièces d'achat déjà engagées et les achats objectifs décalés du délai.
      t.achats[m] = Math.max(t.engages[m], src >= 0 ? Math.round(prevu.achats[src] * (1 + cfg.tvaAchats / 10000)) : 0);
      t.charges[m] = prevu.charges[m];
    }
    t.tva[m] = m > 0 ? Math.max(0, tvaCol(m - 1) - tvaDed(m - 1)) : 0;
    t.decaissements[m] = t.achats[m] + t.charges[m] + t.tva[m];
    solde += t.encaissements[m] - t.decaissements[m];
    t.fin[m] = solde;
  }
  return t;
}

// ---------- Alertes ----------
export type Alerte = { niveau: "rouge" | "orange" | "info"; texte: string; lien?: string };
export function ecartPct(reel: number, objectif: number) { return objectif ? ((reel - objectif) / Math.abs(objectif)) * 100 : 0; }

// ---------- Besoins de réassort ----------
/** Besoin par article : ventes des 90 derniers jours × couverture × tendance des objectifs − stock − déjà commandé. */
export async function besoinsReassort(t: { id: string; settings: TenantSettings }, R: Reel, coefTendance: number) {
  const cfg = configPrev(t.settings);
  const prods = await db.query.products.findMany({ where: and(eq(schema.products.tenantId, t.id), eq(schema.products.active, true)) });
  const parents = new Map(prods.map((p) => [p.id, p]));
  const enCde = await onOrder(t.id);
  const out: { productId: string; name: string; sku: string | null; fournisseur: string; vente90: number; stock: number; enCommande: number; besoin: number; paCents: number | null }[] = [];
  for (const p of prods) {
    if (p.stock === null) continue;
    const v = R.articles.get(p.id) ?? 0;
    if (v <= 0) continue;
    const parProf = p.parentId ? parents.get(p.parentId)?.profile ?? {} : {};
    const fournisseur = fournisseurDe(p.profile as Record<string, unknown>) || fournisseurDe(parProf as Record<string, unknown>) || "(sans fournisseur)";
    const prevu = (v / 90) * cfg.couverture * coefTendance;
    const c = enCde.get(p.id) ?? 0;
    const besoin = Math.ceil(prevu - (p.stock ?? 0) - c);
    if (besoin <= 0) continue;
    out.push({ productId: p.id, name: p.name, sku: p.sku, fournisseur, vente90: v, stock: p.stock ?? 0, enCommande: c, besoin, paCents: prixAchatChez(p, fournisseur) });
  }
  out.sort((a, b) => a.fournisseur.localeCompare(b.fournisseur, "fr") || a.name.localeCompare(b.name, "fr"));
  return out;
}

export const eur = (c: number) => (c / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
export const fmt = (indic: string, v: number) => (INDICATEURS.find((i) => i.key === indic)?.unite === "nb" ? Math.round(v).toLocaleString("fr-FR") : eur(v));

// ---------- Synthèse pour Statistics ----------
export type LigneComp = { key: string; label: string; unite: string; obj: Serie; reel: Serie; objCumul: number; reelCumul: number; objAnnuel: number; atterrissage: number; atteinte: number | null };
/** Tout ce que les écrans du Prévisionnel affichent, pour une année, un scénario et un établissement (« » = consolidé). */
export async function synthese(t: { id: string; settings: TenantSettings }, annee: number, scenario: Scenario, etab: string) {
  const cfg = configPrev(t.settings);
  const { principal } = etabsDe(t.settings);
  const [R, lb, { list: charges, reel: chargesReel }, pa] = await Promise.all([realise(t, annee), lireBudgets(t.id, annee, scenario, etab, cfg, t.settings), lireCharges(t.id, annee), piecesAchatEngagees(t, annee)]);
  const { b, derive } = lb;
  const chargesSc = chargesScenario(charges, t.settings, scenario);
  // Les achats sont portés par l'établissement du dépôt principal.
  const achatsVisibles = !etab || etab === principal;
  const ecoules = moisEcoules(annee);
  const prorata = prorataMoisCourant(annee);
  const poidsMois = (m: number) => (m < ecoules - 1 ? 1 : m === ecoules - 1 ? prorata : 0);
  const lignes: LigneComp[] = INDICATEURS.map((i) => {
    const o = obj(b, i.key);
    const r = serieReel(R, i.key, etab).map((x, m) => (m < ecoules ? x : 0));
    const niveau = estNiveau(i.key);
    const objCumul = niveau ? o[ecoules - 1] ?? 0 : o.reduce((a, x, m) => a + x * poidsMois(m), 0);
    const reelCumul = niveau ? r[ecoules - 1] ?? 0 : somme(r);
    const taux = objCumul ? Math.max(0.5, Math.min(1.5, reelCumul / objCumul)) : 1;
    const reste = o.reduce((a, x, m) => a + x * (1 - poidsMois(m)), 0);
    const atterrissage = niveau ? (ecoules >= 12 ? reelCumul : o[11] || reelCumul) : Math.round(reelCumul + reste * taux);
    return { key: i.key, label: i.label, unite: i.unite, obj: o, reel: r, objCumul: Math.round(objCumul), reelCumul, objAnnuel: total(i.key, o), atterrissage, atteinte: objCumul ? (reelCumul / objCumul) * 100 : null };
  });
  const L = (k: string) => lignes.find((l) => l.key === k)!;
  const prev = bilan("prevu", L("ca_ht").obj, L("marge").obj, chargesSc, chargesReel, annee, etab);
  const reel = bilan("reel", L("ca_ht").reel, L("marge").reel, charges, chargesReel, annee, etab, ecoules);
  // Mixte « atterrissage » : réel sur les mois écoulés, prévu ensuite.
  const mixte = (a: Serie, p: Serie) => a.map((x, m) => (m < ecoules ? x : p[m]));
  const proj = bilan("prevu", mixte(L("ca_ht").reel, L("ca_ht").obj), mixte(L("marge").reel, L("marge").obj), chargesSc, chargesReel, annee, etab);
  proj.fixes = mixte(reel.fixes, prev.fixes); proj.variables = mixte(reel.variables, prev.variables);
  proj.resultat = proj.marge.map((x, i) => x - proj.fixes[i] - proj.variables[i]);
  const treso = tresorerie(cfg, annee, ecoules,
    { enc: serieReel(R, "encaissements", etab), fourn: serieReel(R, "decaiss_fourn", etab), charges: reel.chargesTtc, tvaCol: serieReel(R, "tva_collectee", etab), achatsTtc: serieReel(R, "achats_ttc", etab) },
    { ca: L("ca_ht").obj, achats: L("achats_ht").obj, charges: prev.chargesTtc, chargesHt: plus(prev.fixes, prev.variables), engages: achatsVisibles ? pa.parMois : zero() },
    etab ? 0 : cfg.tresoInitialeCents);
  // Alertes d'écart
  const alertes: Alerte[] = [];
  const seuil = cfg.seuilAlerte;
  const q = new URLSearchParams({ annee: String(annee), scenario, etab }).toString();
  if (!somme(L("ca_ht").obj)) alertes.push({ niveau: "info", texte: "Aucun objectif de chiffre d'affaires pour ce scénario : saisis-les ou génère-les depuis l'historique.", lien: `/app/parametres/previsionnel?${q}` });
  // Une alerte par indicateur : mois hors seuil, le pire écart, et le cumul.
  for (const l of lignes) {
    const mauvais: { m: number; e: number; o: number }[] = [];
    for (let m = 0; m < ecoules; m++) {
      const o = l.obj[m] * (estNiveau(l.key) ? 1 : poidsMois(m));
      if (!o) continue;
      const e = ecartPct(l.reel[m], o);
      if (l.key === "stock" || l.key === "achats_ht" ? e > seuil : e < -seuil) mauvais.push({ m, e, o });
    }
    if (!mauvais.length) continue;
    const pire = mauvais.reduce((a, x) => (Math.abs(x.e) > Math.abs(a.e) ? x : a));
    const ec = l.atteinte !== null ? l.atteinte - 100 : 0;
    const mois = mauvais.length > 3 ? `${mauvais.length} mois` : mauvais.map((x) => MOIS_LONG[x.m]).join(", ");
    alertes.push({
      niveau: Math.abs(pire.e) >= 2 * seuil ? "rouge" : "orange",
      texte: `${l.label} hors objectif sur ${mois} : pire écart en ${MOIS_LONG[pire.m]}${pire.m === ecoules - 1 && prorata < 1 ? " (au prorata)" : ""} (${fmt(l.key, l.reel[pire.m])} pour ${fmt(l.key, Math.round(pire.o))}, ${pire.e > 0 ? "+" : ""}${pire.e.toFixed(0)} %)${estNiveau(l.key) ? "" : ` · cumul ${ec > 0 ? "+" : ""}${ec.toFixed(0)} %`}`,
      lien: `/app/statistiques/previsionnel?${q}&indic=${l.key}`,
    });
  }
  for (let m = 0; m < ecoules; m++) {
    const pf = prev.fixes[m] + prev.variables[m], rf = reel.fixes[m] + reel.variables[m];
    if (pf && ecartPct(rf, pf) > seuil) alertes.push({ niveau: "orange", texte: `Charges de ${MOIS_LONG[m]} : ${eur(rf)} pour ${eur(pf)} prévues (+${ecartPct(rf, pf).toFixed(0)} %)` });
  }
  if (reel.nonPointees) alertes.push({ niveau: "info", texte: `${reel.nonPointees} charge(s) des mois écoulés non pointée(s) : le prévu est repris.`, lien: `/app/parametres/previsionnel/charges-reelles?annee=${annee}` });
  if (achatsVisibles && pa.enRetard > 0) alertes.push({ niveau: "rouge", texte: `${eur(pa.enRetard)} de pièces d'achat à échéance dépassée (factures ou réceptions à payer) : comptées sur le mois en cours.`, lien: `/app/statistiques/previsionnel/tresorerie?${q}#pieces` });
  if (achatsVisibles) {
    const livr = pa.livraisons, oa = L("achats_ht").obj;
    for (let m = Math.max(0, ecoules - 1); m < 12; m++) if (oa[m] && livr[m] > oa[m] * (1 + seuil / 100)) alertes.push({ niveau: "orange", texte: `Achats engagés pour ${MOIS_LONG[m]} (commandes et annonces) : ${eur(livr[m])} HT pour ${eur(oa[m])} d'objectif d'achats.`, lien: `/app/statistiques/previsionnel/tresorerie?${q}#pieces` });
  }
  const neg = treso.fin.findIndex((x, m) => m >= ecoules - 1 && x < 0);
  if (neg >= 0) alertes.push({ niveau: "rouge", texte: `Trésorerie prévisionnelle négative en ${MOIS_LONG[neg]} (${eur(treso.fin[neg])}).`, lien: `/app/statistiques/previsionnel/tresorerie?${q}` });
  const pmP = pointMort(prev, annee), pmA = pointMort(proj, annee);
  if (pmA.seuil !== null && pmA.margeSecurite !== null && pmA.margeSecurite < 0) alertes.push({ niveau: "rouge", texte: `À ce rythme, le seuil de rentabilité (${eur(pmA.seuil)}) ne serait pas atteint cette année.` });
  // Familles et vendeurs sous l'objectif (cumul)
  for (const axe of ["famille", "vendeur"] as const) {
    const sr = sousReel(R, axe, etab);
    for (const k of b.keys()) {
      const [a, cle, ind] = k.split("|");
      if (a !== axe || ind !== "ca_ht") continue;
      const o = b.get(k)!.reduce((s, x, m) => s + x * poidsMois(m), 0);
      const r = somme((sr.get(cle)?.ca_ht ?? zero()).slice(0, ecoules));
      if (o && ecartPct(r, o) < -seuil) alertes.push({ niveau: "orange", texte: `${axe === "famille" ? "Famille" : "Vendeur"} ${cle} : CA cumulé ${eur(r)} pour ${eur(Math.round(o))} prévus (${ecartPct(r, o).toFixed(0)} %)`, lien: `/app/statistiques/previsionnel/details?${q}&axe=${axe}` });
    }
  }
  const piecesAchat = achatsVisibles ? pa : { ...pa, pieces: [], parMois: zero(), livraisons: zero(), total: 0, enRetard: 0 };
  return { piecesAchat, cfg, R, b, derive, base: lb.base, ecoules, prorata, lignes, prev, reel, proj, treso, alertes, pmP, pmA, charges, chargesReel };
}

// ---------- Pièces d'achat engagées (GYL : « inclure les pièces d'achat nécessaires dans le prévisionnel ») ----------
export type PieceAchat = { type: "commande" | "annonce" | "reception" | "facture"; ref: string; lien: string; fournisseur: string; htCents: number; ttcCents: number; livraison: string | null; echeance: string; mois: number; enRetard: boolean };
const plusJours = (j: string, n: number) => { const d = new Date(j + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
/**
 * Décaissements fournisseurs déjà connus par les pièces d'achat : factures à payer (échéance), réceptions non facturées,
 * annonces et commandes en cours (livraison prévue + délai fournisseurs). Une échéance dépassée tombe sur le mois en cours.
 */
export async function piecesAchatEngagees(t: { id: string; settings: TenantSettings }, annee: number) {
  const cfg = configPrev(t.settings);
  const tva = 1 + cfg.tvaAchats / 10000;
  const auj = jourParis(new Date());
  const [cdes, ans, recs, ffs] = await Promise.all([
    db.query.purchaseOrders.findMany({ where: and(eq(schema.purchaseOrders.tenantId, t.id), inArray(schema.purchaseOrders.status, ["envoyee", "partielle"])) }),
    db.query.annonces.findMany({ where: and(eq(schema.annonces.tenantId, t.id), inArray(schema.annonces.status, ["annoncee", "partielle"])) }),
    db.query.receptions.findMany({ where: eq(schema.receptions.tenantId, t.id) }),
    db.query.facturesFournisseurs.findMany({ where: and(eq(schema.facturesFournisseurs.tenantId, t.id), eq(schema.facturesFournisseurs.status, "a_payer")) }),
  ]);
  const delais = await delaisFournisseurs(t.id, t.settings);
  const out: PieceAchat[] = [];
  const ajoute = (p: Omit<PieceAchat, "mois" | "enRetard">) => {
    if (!p.ttcCents) return;
    const enRetard = p.echeance < auj;
    const e = enRetard ? auj : p.echeance;
    const mois = Number(e.slice(0, 4)) === annee ? Number(e.slice(5, 7)) - 1 : -1;
    out.push({ ...p, mois, enRetard });
  };
  const pad = (n: number) => String(n).padStart(5, "0");
  for (const f of ffs.filter((x) => x.type !== "retour")) ajoute({ type: "facture", ref: refPieceFf(f.type, f.number), lien: `/app/achats/factures/fiche?id=${f.id}`, fournisseur: f.supplier, htCents: signeFf(f.type) * f.totalHtCents, ttcCents: signeFf(f.type) * f.totalTtcCents, livraison: null, echeance: f.dueDate ?? plusJours(f.date, delais.de(f.supplier)) });
  for (const r of recs) {
    const ht = r.lines.reduce((a, l) => a + Math.round(Math.max(0, l.qty - (l.facture ?? 0)) * (l.unitCostCents ?? 0)), 0);
    if (!ht) continue;
    const j = jourParis(r.createdAt);
    ajoute({ type: "reception", ref: `R${pad(r.number)}`, lien: `/app/achats/factures/fiche?receptions=${r.id}`, fournisseur: r.supplier, htCents: ht, ttcCents: Math.round(ht * tva), livraison: j, echeance: plusJours(j, delais.de(r.supplier)) });
  }
  const cdesAnnoncees = new Set(ans.map((a) => a.orderId).filter(Boolean));
  for (const a of ans) {
    const ht = a.lines.reduce((s, l) => s + Math.round(Math.max(0, l.qty - (l.recu ?? 0)) * (l.unitCostCents ?? 0)), 0);
    const liv = a.expectedDate ?? jourParis(a.createdAt);
    ajoute({ type: "annonce", ref: `AL${pad(a.number)}`, lien: `/app/stock/receptions/fiche?annonce=${a.id}`, fournisseur: a.supplier, htCents: ht, ttcCents: Math.round(ht * tva), livraison: liv, echeance: plusJours(liv < auj ? auj : liv, delais.de(a.supplier)) });
  }
  for (const c of cdes) {
    if (cdesAnnoncees.has(c.id)) continue; // déjà comptée par son annonce de livraison
    const ht = c.lines.reduce((s, l) => s + Math.round(Math.max(0, l.qty - (l.received ?? 0)) * (l.unitCostCents ?? 0)), 0);
    const liv = c.expectedDate ?? plusJours(jourParis(c.createdAt), 15);
    ajoute({ type: "commande", ref: `C${pad(c.number)}`, lien: `/app/stock/commandes/fiche?id=${c.id}`, fournisseur: c.supplier, htCents: ht, ttcCents: Math.round(ht * tva), livraison: liv, echeance: plusJours(liv < auj ? auj : liv, delais.de(c.supplier)) });
  }
  out.sort((a, b) => a.echeance.localeCompare(b.echeance));
  const parMois = zero();
  for (const p of out) if (p.mois >= 0) parMois[p.mois] += p.ttcCents;
  // Achats HT attendus (livraisons à venir), par mois de livraison prévue.
  const livraisons = zero();
  for (const p of out) if ((p.type === "commande" || p.type === "annonce") && p.livraison && Number(p.livraison.slice(0, 4)) === annee) livraisons[Math.max(Number(p.livraison.slice(5, 7)) - 1, moisEcoules(annee) - 1)] += p.htCents;
  return { pieces: out, parMois, livraisons, total: out.reduce((a, p) => a + p.ttcCents, 0), enRetard: out.filter((p) => p.enRetard).reduce((a, p) => a + p.ttcCents, 0) };
}
