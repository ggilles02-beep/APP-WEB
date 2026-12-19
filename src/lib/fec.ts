import { FUSEAU_SQL } from "@/lib/fuseau-sql";
import { FUSEAU } from "@/lib/fuseau";
import "server-only";
import { and, asc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { comptesFor, padCompte } from "@/lib/societe";
import { totaux } from "@/lib/negoce";
import { calculPied } from "@/lib/pied";
import { vatPart } from "@/lib/money";
import { libellePaiement } from "@/lib/modes-paiement";
import type { TenantSettings } from "@/lib/metiers";

/**
 * Fichier des écritures comptables (FEC, art. A47 A-1 du LPF) : lecture seule des tickets, pièces de négoce, achats et opérations de caisse.
 * Rien n'est écrit en base : ni tickets, ni chaîne NF525.
 */
export type FecReglages = { journalVE: string; journalVN: string; journalHA: string; journalBQ: string; journalOD: string; compteAchat: string; compteTvaAchat: string; compteBanque: string; compteAttente: string; compteAcompte: string };
export const FEC_DEFAUT: FecReglages = { journalVE: "VE", journalVN: "VN", journalHA: "HA", journalBQ: "BQ", journalOD: "OD", compteAchat: "607000", compteTvaAchat: "445660", compteBanque: "512000", compteAttente: "471000", compteAcompte: "419100" };
export function fecReglages(s: TenantSettings): FecReglages {
  const c = ((s.company as Record<string, unknown> | undefined)?.fec ?? {}) as Partial<FecReglages>;
  const L = comptesFor(s).longueur;
  const j = (v: string | undefined, d: string) => (v || d).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3) || d;
  const a = (v: string | undefined, d: string) => padCompte((v || d).replace(/\s/g, ""), L);
  return {
    journalVE: j(c.journalVE, "VE"), journalVN: j(c.journalVN, "VN"), journalHA: j(c.journalHA, "HA"), journalBQ: j(c.journalBQ, "BQ"), journalOD: j(c.journalOD, "OD"),
    compteAchat: a(c.compteAchat, FEC_DEFAUT.compteAchat), compteTvaAchat: a(c.compteTvaAchat, FEC_DEFAUT.compteTvaAchat), compteBanque: a(c.compteBanque, FEC_DEFAUT.compteBanque),
    compteAttente: a(c.compteAttente, FEC_DEFAUT.compteAttente), compteAcompte: a(c.compteAcompte, FEC_DEFAUT.compteAcompte),
  };
}

export type LigneFec = { compte: string; aux?: string; auxLib?: string; libelle: string; debit: number; credit: number };
export type EcritureFec = { journal: string; date: string; piece: string; pieceDate: string; libelle: string; lignes: LigneFec[]; num?: number };
export type Controle = { niveau: "ok" | "alerte" | "erreur"; texte: string };
export type ResultatFec = { ecritures: EcritureFec[]; controles: Controle[]; definitif: boolean; stats: Record<string, number>; reglages: FecReglages };

const LIB_COMPTE: [string, string][] = [["4457", "TVA collectée"], ["4456", "TVA déductible"], ["4191", "Clients - acomptes et avoirs"], ["419", "Clients - avoirs et acomptes"], ["411", "Clients"], ["401", "Fournisseurs"], ["53", "Caisse"], ["511", "Valeurs à l'encaissement"], ["512", "Banque"], ["471", "Compte d'attente"], ["607", "Achats de marchandises"], ["60", "Achats"], ["61", "Services extérieurs"], ["62", "Autres services extérieurs"], ["707", "Ventes de marchandises"], ["70", "Ventes"], ["758", "Produits divers de gestion courante"], ["658", "Charges diverses de gestion courante"]];
export const libCompte = (n: string) => LIB_COMPTE.find(([p]) => n.startsWith(p))?.[1] ?? `Compte ${n}`;
const JOURNAUX_LIB = (r: FecReglages): Record<string, string> => ({ [r.journalVE]: "Ventes caisse", [r.journalVN]: "Ventes négoce", [r.journalHA]: "Achats", [r.journalBQ]: "Règlements clients et fournisseurs", [r.journalOD]: "Opérations diverses de caisse" });
export const journalLib = (r: FecReglages, code: string) => JOURNAUX_LIB(r)[code] ?? code;

const frDate = (iso: string) => iso.split("-").reverse().join("/");
const ymd = (iso: string) => iso.replace(/-/g, "");
const parisDate = (d: Date | string) => new Date(d).toLocaleDateString("fr-CA", { timeZone: FUSEAU });

export async function construireFec(tenantId: string, settings: TenantSettings, du: string, au: string): Promise<ResultatFec> {
  const c = comptesFor(settings);
  const R = fecReglages(settings);
  const ecritures: EcritureFec[] = [];
  const controles: Controle[] = [];
  const stats: Record<string, number> = { tickets: 0, negoce: 0, achats: 0, reglements: 0, operations: 0 };

  // Tiers : code auxiliaire par nom (clients : par identifiant ; fournisseurs : par nom, les pièces d'achat ne portent que le nom).
  const tiers = await db.select({ id: schema.customers.id, name: schema.customers.name, type: schema.customers.type, profile: schema.customers.profile }).from(schema.customers).where(eq(schema.customers.tenantId, tenantId));
  const auxClient = new Map<string, { aux: string; nom: string }>();
  const auxFourn = new Map<string, { aux: string; nom: string }>();
  for (const t of tiers) {
    const aux = String((t.profile as Record<string, unknown> | null)?.codeAux ?? "");
    if (!aux) continue;
    if (t.type === "client") auxClient.set(t.id, { aux, nom: t.name });
    if (t.type === "fournisseur") auxFourn.set(t.name.trim().toLowerCase(), { aux, nom: t.name });
  }
  let sansAuxClient = 0, sansAuxFourn = 0;

  // Familles comptables : comptes par famille d'article (sinon comptes par taux de TVA).
  const familles = await db.select().from(schema.famillesComptables).where(eq(schema.famillesComptables.tenantId, tenantId));
  const parFamille = new Map(familles.map((f) => [f.code, f]));
  const padC = (v: string) => padCompte(v.replace(/\s/g, ""), c.longueur);

  // ---------- 1. Ventes de caisse : une écriture par jour (centralisation journalière, détail dans les tickets) ----------
  {
    const S = schema.sales;
    const jour = sql<string>`to_char(${S.createdAt} AT TIME ZONE ${FUSEAU_SQL}, 'YYYY-MM-DD')`;
    const ventes = await db.select({ id: S.id, jour, number: S.number, total: S.totalCents, arrondi: sql<string>`coalesce(${S.extra}->>'arrondi','0')` }).from(S)
      .where(and(eq(S.tenantId, tenantId), sql`${S.createdAt} >= (${du}::date)::timestamp AT TIME ZONE ${FUSEAU_SQL}`, sql`${S.createdAt} < ((${au}::date + 1))::timestamp AT TIME ZONE ${FUSEAU_SQL}`));
    stats.tickets = ventes.length;
    const jourDe = new Map(ventes.map((v) => [v.id, v.jour]));
    const ids = ventes.map((v) => v.id);
    type J = { pay: Map<string, number>; cr: Map<string, { compte: string; lib: string; montant: number }>; min: number; max: number };
    const jours = new Map<string, J>();
    const J = (d: string) => { let j = jours.get(d); if (!j) { j = { pay: new Map(), cr: new Map(), min: Infinity, max: 0 }; jours.set(d, j); } return j; };
    for (const v of ventes) { const j = J(v.jour); j.min = Math.min(j.min, v.number); j.max = Math.max(j.max, v.number); }
    if (ids.length) {
      const pays = await db.select({ saleId: schema.payments.saleId, method: schema.payments.method, amount: schema.payments.amountCents }).from(schema.payments).where(inArray(schema.payments.saleId, ids));
      for (const p of pays) { const j = J(jourDe.get(p.saleId)!); j.pay.set(p.method, (j.pay.get(p.method) ?? 0) + p.amount); }
      const lignes = await db.select({ saleId: schema.saleLines.saleId, rate: schema.saleLines.vatRate, total: schema.saleLines.totalCents, famille: sql<string>`coalesce(${schema.products.profile}->>'familleComptable','')` })
        .from(schema.saleLines).leftJoin(schema.products, eq(schema.products.id, schema.saleLines.productId)).where(inArray(schema.saleLines.saleId, ids));
      for (const l of lignes) {
        const j = J(jourDe.get(l.saleId)!);
        const f = l.famille ? parFamille.get(l.famille) : undefined;
        const cv = padC(f?.compteVente || c.ventes[l.rate] || "707000");
        const ct = padC(f?.compteTvaVente || c.tva[l.rate] || "445710");
        const tva = vatPart(l.total, l.rate);
        const add = (compte: string, lib: string, m: number) => { if (!m) return; const k = compte; const x = j.cr.get(k); if (x) x.montant += m; else j.cr.set(k, { compte, lib, montant: m }); };
        add(cv, `Ventes ${(l.rate / 100).toLocaleString("fr-FR")} %`, l.total - tva);
        if (l.rate > 0 || tva) add(ct, `TVA collectée ${(l.rate / 100).toLocaleString("fr-FR")} %`, tva);
      }
    }
    for (const [d, j] of [...jours.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      const lib = `Ventes du ${frDate(d)} (tickets ${j.min}${j.max !== j.min ? ` à ${j.max}` : ""})`;
      const lg: LigneFec[] = [];
      let debit = 0, credit = 0;
      for (const [m, a] of [...j.pay.entries()].sort()) {
        const compte = m === "arrhes" ? R.compteAcompte : c.reglements[m] || "511000";
        lg.push({ compte, libelle: `${lib} - ${m === "arrhes" ? "Arrhes déduites" : libellePaiement(settings, m)}`, debit: a > 0 ? a : 0, credit: a < 0 ? -a : 0 }); debit += a > 0 ? a : 0; credit += a < 0 ? -a : 0;
      }
      for (const x of [...j.cr.values()].sort((p, q) => p.compte.localeCompare(q.compte))) {
        lg.push({ compte: x.compte, libelle: `${lib} - ${x.lib}`, debit: x.montant < 0 ? -x.montant : 0, credit: x.montant > 0 ? x.montant : 0 });
        debit += x.montant < 0 ? -x.montant : 0; credit += x.montant > 0 ? x.montant : 0;
      }
      // Arrondi des espèces : l'écart entre encaissé et vendu va au compte d'écart réglé dans Comptes comptables.
      const ecart = debit - credit;
      if (ecart > 0) lg.push({ compte: c.ecartPlus, libelle: `${lib} - Arrondi des espèces`, debit: 0, credit: ecart });
      if (ecart < 0) lg.push({ compte: c.ecartMoins, libelle: `${lib} - Arrondi des espèces`, debit: -ecart, credit: 0 });
      ecritures.push({ journal: R.journalVE, date: d, piece: `${R.journalVE}${ymd(d)}`, pieceDate: d, libelle: lib, lignes: lg });
    }
    const totalTickets = ventes.reduce((s, v) => s + v.total, 0);
    controles.push({ niveau: "ok", texte: `${ventes.length} ticket(s) de caisse sur ${jours.size} jour(s) : ${(totalTickets / 100).toFixed(2).replace(".", ",")} € TTC` });
  }

  // ---------- 2. Négoce : factures et avoirs ; règlements ----------
  {
    const docs = await db.query.salesDocs.findMany({
      where: and(eq(schema.salesDocs.tenantId, tenantId), inArray(schema.salesDocs.type, ["facture", "avoir", "avoir_stock"]), gte(schema.salesDocs.date, du), lte(schema.salesDocs.date, au)),
      orderBy: [asc(schema.salesDocs.date), asc(schema.salesDocs.number)],
    });
    stats.negoce = docs.length;
    const prefixe: Record<string, string> = { facture: "F", avoir: "AV", avoir_stock: "AVS" };
    let acomptes = 0;
    for (const d of docs) {
      const t = totaux(d.lines, d.pied), piece = `${prefixe[d.type]}${String(d.number).padStart(5, "0")}`, av = d.type !== "facture";
      const aux = d.customerId ? auxClient.get(d.customerId) : undefined;
      if (!aux) sansAuxClient++;
      if (t.acompte > 0) acomptes++;
      const lg: LigneFec[] = [];
      const ligne = (compte: string, libelle: string, montant: number, debitSide: boolean, avecAux = false) => {
        if (!montant) return;
        const deb = av ? !debitSide : debitSide;
        lg.push({ compte, libelle, debit: deb ? montant : 0, credit: deb ? 0 : montant, ...(avecAux && aux ? { aux: aux.aux, auxLib: aux.nom } : {}) });
      };
      const taux = t.parTaux;
      const reste = t.ttc - taux.reduce((s, [, x]) => s + x.base + x.tva, 0);
      ligne(c.collectifClient, `${d.customerName} - ${piece}`, t.ttc, true, true);
      taux.forEach(([r, x], i) => {
        ligne(padC(c.ventes[r] || "707000"), `${d.customerName} - HT ${(r / 100).toLocaleString("fr-FR")} %`, x.base + (i === 0 ? reste : 0), false);
        ligne(padC(c.tva[r] || "445710"), `${d.customerName} - TVA ${(r / 100).toLocaleString("fr-FR")} %`, x.tva, false);
      });
      if (!taux.length) ligne(padC(c.ventes[0] || "707000"), d.customerName, t.ttc, false);
      ecritures.push({ journal: R.journalVN, date: d.date, piece, pieceDate: d.date, libelle: `${d.type === "facture" ? "Facture" : "Avoir"} ${piece} - ${d.customerName}`, lignes: lg });
    }
    if (acomptes) controles.push({ niveau: "alerte", texte: `${acomptes} facture(s) négoce avec un acompte déduit : l'écriture de l'acompte versé n'est pas générée (à voir avec l'expert-comptable).` });
    // Règlements de factures (date de paiement dans l'exercice).
    const payees = await db.query.salesDocs.findMany({ where: and(eq(schema.salesDocs.tenantId, tenantId), eq(schema.salesDocs.type, "facture"), sql`${schema.salesDocs.paidAt} is not null`), orderBy: [asc(schema.salesDocs.paidAt)] });
    for (const d of payees) {
      const jour = parisDate(d.paidAt!);
      if (jour < du || jour > au) continue;
      const t = totaux(d.lines, d.pied);
      const montant = t.net;
      if (montant <= 0) continue;
      const aux = d.customerId ? auxClient.get(d.customerId) : undefined;
      const piece = `F${String(d.number).padStart(5, "0")}`;
      const m = d.paymentMethod || "";
      ecritures.push({ journal: R.journalBQ, date: jour, piece, pieceDate: d.date, libelle: `Règlement ${piece} - ${d.customerName}`, lignes: [
        { compte: c.reglements[m] || R.compteBanque, libelle: `Règlement ${piece} - ${d.customerName}`, debit: montant, credit: 0 },
        { compte: c.collectifClient, libelle: `Règlement ${piece} - ${d.customerName}`, debit: 0, credit: montant, ...(aux ? { aux: aux.aux, auxLib: aux.nom } : {}) },
      ] });
      stats.reglements++;
    }
  }

  // ---------- 3. Achats : factures et avoirs fournisseurs ; règlements ----------
  {
    const fs = await db.query.facturesFournisseurs.findMany({
      where: and(eq(schema.facturesFournisseurs.tenantId, tenantId), inArray(schema.facturesFournisseurs.type, ["facture", "avoir", "avoir_stock"]), gte(schema.facturesFournisseurs.date, du), lte(schema.facturesFournisseurs.date, au)),
      orderBy: [asc(schema.facturesFournisseurs.date), asc(schema.facturesFournisseurs.number)],
    });
    const prodIds = [...new Set(fs.flatMap((f) => f.lines.map((l) => l.productId)))];
    const prods = prodIds.length ? await db.select({ id: schema.products.id, famille: sql<string>`coalesce(${schema.products.profile}->>'familleComptable','')` }).from(schema.products).where(and(eq(schema.products.tenantId, tenantId), inArray(schema.products.id, prodIds))) : [];
    const familleDe = new Map(prods.map((p) => [p.id, p.famille]));
    const pref: Record<string, string> = { facture: "FF", avoir: "AFF", avoir_stock: "AFS" };
    for (const f of fs) {
      if (f.status === "annulee") continue;
      const av = f.type !== "facture";
      const piece = `${pref[f.type]}${String(f.number).padStart(5, "0")}`;
      const aux = auxFourn.get(f.supplier.trim().toLowerCase());
      if (!aux) sansAuxFourn++;
      // Bases par taux et par compte de charge (famille de l'article, sinon compte d'achat par défaut).
      const bases = new Map<number, Map<string, { cb: string; ct: string; m: number }>>();
      for (const l of f.lines) {
        const fam = parFamille.get(familleDe.get(l.productId) ?? "");
        const cb = padC(fam?.compteAchat || R.compteAchat), ct = padC(fam?.compteTvaAchat || R.compteTvaAchat);
        const m = Math.round(l.qty * l.unitCostCents) + Math.round((l.ecoCents ?? 0) * l.qty);
        const g = bases.get(l.vatRate) ?? new Map();
        const x = g.get(cb + "|" + ct) ?? { cb, ct, m: 0 };
        x.m += m; g.set(cb + "|" + ct, x); bases.set(l.vatRate, g);
      }
      const cp = calculPied([...bases.entries()].map(([r, g]) => [r, [...g.values()].reduce((s, x) => s + x.m, 0)] as [number, number]), f.pied);
      const lg: LigneFec[] = [];
      const ligne = (compte: string, libelle: string, montant: number, debitSide: boolean, avecAux = false) => {
        if (!montant) return;
        const deb = av ? !debitSide : debitSide;
        lg.push({ compte, libelle, debit: deb ? montant : 0, credit: deb ? 0 : montant, ...(avecAux && aux ? { aux: aux.aux, auxLib: aux.nom } : {}) });
      };
      const reste = cp.ttc - cp.parTaux.reduce((s, x) => s + x.base + x.tva, 0);
      cp.parTaux.forEach((pt, i) => {
        const groupes = [...(bases.get(pt.taux)?.values() ?? [])];
        const brut = groupes.reduce((s, x) => s + x.m, 0);
        const ecartBase = pt.base - brut + (i === 0 ? reste : 0);
        groupes.forEach((g, k) => ligne(g.cb, `${f.supplier} - ${piece} HT ${(pt.taux / 100).toLocaleString("fr-FR")} %`, g.m + (k === 0 ? ecartBase : 0), true));
        if (!groupes.length) ligne(R.compteAchat, `${f.supplier} - ${piece}`, pt.base + (i === 0 ? reste : 0), true);
        ligne(groupes[0]?.ct ?? R.compteTvaAchat, `${f.supplier} - ${piece} TVA ${(pt.taux / 100).toLocaleString("fr-FR")} %`, pt.tva, true);
      });
      ligne(c.collectifFournisseur, `${f.supplier} - ${f.supplierRef || piece}`, cp.ttc, false, true);
      ecritures.push({ journal: R.journalHA, date: f.date, piece, pieceDate: f.date, libelle: `${av ? "Avoir" : "Facture"} fournisseur ${f.supplierRef || piece} - ${f.supplier}`, lignes: lg });
      stats.achats++;
    }
    const payees = await db.query.facturesFournisseurs.findMany({ where: and(eq(schema.facturesFournisseurs.tenantId, tenantId), eq(schema.facturesFournisseurs.type, "facture"), eq(schema.facturesFournisseurs.status, "payee"), sql`${schema.facturesFournisseurs.paidAt} is not null`) });
    for (const f of payees) {
      const jour = parisDate(f.paidAt!);
      if (jour < du || jour > au || f.totalTtcCents <= 0) continue;
      const aux = auxFourn.get(f.supplier.trim().toLowerCase());
      const piece = `FF${String(f.number).padStart(5, "0")}`;
      ecritures.push({ journal: R.journalBQ, date: jour, piece, pieceDate: f.date, libelle: `Règlement ${f.supplierRef || piece} - ${f.supplier}`, lignes: [
        { compte: c.collectifFournisseur, libelle: `Règlement ${f.supplierRef || piece} - ${f.supplier}`, debit: f.totalTtcCents, credit: 0, ...(aux ? { aux: aux.aux, auxLib: aux.nom } : {}) },
        { compte: R.compteBanque, libelle: `Règlement ${f.supplierRef || piece} - ${f.supplier}`, debit: 0, credit: f.totalTtcCents },
      ] });
      stats.reglements++;
    }
  }

  // ---------- 4. Opérations de caisse (entrées et sorties d'espèces ou autres modes) : compte d'attente en contrepartie ----------
  {
    const O = schema.operationsCaisse;
    const ops = await db.select().from(O).where(and(eq(O.tenantId, tenantId), sql`${O.createdAt} >= (${du}::date)::timestamp AT TIME ZONE ${FUSEAU_SQL}`, sql`${O.createdAt} < ((${au}::date + 1))::timestamp AT TIME ZONE ${FUSEAU_SQL}`)).orderBy(asc(O.createdAt));
    stats.operations = ops.length;
    ops.forEach((o, i) => {
      const jour = parisDate(o.createdAt);
      const compte = c.reglements[o.reglement] || "530000";
      const contre = o.reservationId ? R.compteAcompte : R.compteAttente;
      const entree = o.sens === "entree";
      const lib = `${o.label || o.operation}${o.commentaire ? ` - ${o.commentaire}` : ""}`;
      ecritures.push({ journal: R.journalOD, date: jour, piece: `${R.journalOD}${ymd(jour)}-${String(i + 1).padStart(3, "0")}`, pieceDate: jour, libelle: lib, lignes: [
        { compte, libelle: lib, debit: entree ? o.amountCents : 0, credit: entree ? 0 : o.amountCents },
        { compte: contre, libelle: lib, debit: entree ? 0 : o.amountCents, credit: entree ? o.amountCents : 0 },
      ] });
    });
    if (ops.some((o) => !o.reservationId)) controles.push({ niveau: "alerte", texte: `${ops.filter((o) => !o.reservationId).length} opération(s) de caisse imputées au compte d'attente ${R.compteAttente} : le compte définitif est à choisir avec l'expert-comptable.` });
  }

  // ---------- Numérotation continue, tri par date puis journal ----------
  const ordre = [R.journalVE, R.journalVN, R.journalHA, R.journalBQ, R.journalOD];
  ecritures.sort((a, b) => a.date.localeCompare(b.date) || ordre.indexOf(a.journal) - ordre.indexOf(b.journal) || a.piece.localeCompare(b.piece));
  ecritures.forEach((e, i) => { e.num = i + 1; });

  // ---------- Contrôles avant export ----------
  const centimes = (n: number) => (n / 100).toFixed(2).replace(".", ",");
  const desequilibre = ecritures.filter((e) => e.lignes.reduce((s, l) => s + l.debit - l.credit, 0) !== 0);
  controles.push(desequilibre.length
    ? { niveau: "erreur", texte: `${desequilibre.length} écriture(s) déséquilibrée(s) (débit ≠ crédit) : ${desequilibre.slice(0, 3).map((e) => `${e.piece} (${centimes(e.lignes.reduce((s, l) => s + l.debit - l.credit, 0))} €)`).join(", ")}${desequilibre.length > 3 ? "…" : ""}` }
    : { niveau: "ok", texte: `${ecritures.length} écriture(s), chacune équilibrée (débit = crédit)` });
  const totD = ecritures.reduce((s, e) => s + e.lignes.reduce((a, l) => a + l.debit, 0), 0), totC = ecritures.reduce((s, e) => s + e.lignes.reduce((a, l) => a + l.credit, 0), 0);
  controles.push(totD === totC ? { niveau: "ok", texte: `Total débit = total crédit : ${centimes(totD)} €` } : { niveau: "erreur", texte: `Total débit ${centimes(totD)} € différent du total crédit ${centimes(totC)} €` });
  controles.push({ niveau: "ok", texte: `Numérotation continue de 1 à ${ecritures.length}` });
  const vides = ecritures.filter((e) => e.lignes.some((l) => !l.compte));
  if (vides.length) controles.push({ niveau: "erreur", texte: `${vides.length} écriture(s) avec un compte vide` });
  const horsNorme = new Set(ecritures.flatMap((e) => e.lignes.map((l) => l.compte)).filter((x) => !/^\d{3,10}$/.test(x)));
  if (horsNorme.size) controles.push({ niveau: "erreur", texte: `Compte(s) non numérique(s) : ${[...horsNorme].join(", ")}` });
  if (sansAuxClient) controles.push({ niveau: "alerte", texte: `${sansAuxClient} pièce(s) client sans code auxiliaire (client non enregistré ou sans code) : le compte collectif est utilisé seul.` });
  if (sansAuxFourn) controles.push({ niveau: "alerte", texte: `${sansAuxFourn} pièce(s) fournisseur sans code auxiliaire (le fournisseur n'est pas rattaché par son nom dans Data > Fournisseurs).` });
  // Période verrouillée : tous les mois ayant des tickets doivent être clôturés (clôtures mensuelles NF525).
  const mois = (await db.selectDistinct({ m: sql<string>`to_char(${schema.sales.createdAt} AT TIME ZONE ${FUSEAU_SQL}, 'YYYY-MM')` }).from(schema.sales)
    .where(and(eq(schema.sales.tenantId, tenantId), sql`${schema.sales.createdAt} >= (${du}::date)::timestamp AT TIME ZONE ${FUSEAU_SQL}`, sql`${schema.sales.createdAt} < ((${au}::date + 1))::timestamp AT TIME ZONE ${FUSEAU_SQL}`))).map((x) => x.m);
  const faites = new Set((await db.select({ p: schema.cloturesPeriodiques.periode }).from(schema.cloturesPeriodiques).where(and(eq(schema.cloturesPeriodiques.tenantId, tenantId), eq(schema.cloturesPeriodiques.type, "mois")))).map((x) => x.p));
  const nonCloses = mois.filter((m) => !faites.has(m)).sort();
  const aujourdhui = parisDate(new Date());
  const definitif = nonCloses.length === 0 && au < aujourdhui;
  controles.push(definitif ? { niveau: "ok", texte: "Exercice terminé et tous les mois de tickets clôturés : FEC définitif" } : { niveau: "alerte", texte: `FEC provisoire, à ne pas transmettre : ${au >= aujourdhui ? "l'exercice n'est pas terminé" : ""}${au >= aujourdhui && nonCloses.length ? " et " : ""}${nonCloses.length ? `mois non clôturés : ${nonCloses.join(", ")}` : ""}` });
  if (!ecritures.length) controles.push({ niveau: "erreur", texte: "Aucune écriture sur cette période." });
  return { ecritures, controles, definitif, stats, reglages: R };
}

const t = (v: string) => v.replace(/[\t\r\n]+/g, " ").trim();
const mnt = (c: number) => (c / 100).toFixed(2).replace(".", ",");
export const COLONNES_FEC = ["JournalCode", "JournalLib", "EcritureNum", "EcritureDate", "CompteNum", "CompteLib", "CompAuxNum", "CompAuxLib", "PieceRef", "PieceDate", "EcritureLib", "Debit", "Credit", "EcritureLet", "DateLet", "ValidDate", "Montantdevise", "Idevise"];

/** Texte du FEC : séparateur tabulation, dates AAAAMMJJ, montants à virgule décimale, 18 colonnes. */
export function texteFec(r: ResultatFec): string {
  const rows = [COLONNES_FEC.join("\t")];
  for (const e of r.ecritures) for (const l of e.lignes)
    rows.push([e.journal, journalLib(r.reglages, e.journal), String(e.num), ymd(e.date), l.compte, libCompte(l.compte), l.aux ?? "", l.auxLib ? t(l.auxLib) : "", t(e.piece), ymd(e.pieceDate), t(l.libelle || e.libelle), mnt(l.debit), mnt(l.credit), "", "", ymd(e.date), "", ""].join("\t"));
  return rows.join("\r\n") + "\r\n";
}

/** Nom du fichier : SIRENFECAAAAMMJJ (date de clôture de l'exercice). */
export function nomFichierFec(siret: string, au: string, definitif: boolean) {
  const siren = (siret || "").replace(/\D/g, "").slice(0, 9).padEnd(9, "0");
  return `${siren}FEC${ymd(au)}${definitif ? "" : "_PROVISOIRE"}.txt`;
}
