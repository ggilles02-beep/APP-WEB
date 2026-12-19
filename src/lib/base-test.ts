import { FUSEAU } from "@/lib/fuseau";
// Base de test (GYL 10 déc. : « la base doit être alimentée avec un certain nombre d'articles et de documents
// d'achat et de vente et de tickets »). Données fictives marquées (profile.baseTest, note « Base de test »)
// pour pouvoir les retirer ; les tickets de caisse restent (inaltérabilité), leurs articles sont alors désactivés.
import { FUSEAU } from "@/lib/fuseau";
import "server-only";
import { and, eq, inArray, like, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { addMovement } from "@/lib/stock";
import { enregistrerReception } from "@/lib/reception";
import { creerDoc } from "@/lib/negoce-serveur";
import { recordSale } from "@/lib/sales";
import { caissesFor, type TenantSettings } from "@/lib/metiers";
import { modesPaiement } from "@/lib/modes-paiement";
import { logEvent } from "@/lib/events";
import type { NegoceLine, OrderLine, ReceptionLine, FactureFournLine } from "@/db/schema";

export const MARQUE = "Base de test";
export type OptionsBaseTest = { articles: number; clients: number; fournisseurs: number; pieces: number; tickets: number; jours: number };
export const DEFAUT_BASE_TEST: OptionsBaseTest = { articles: 120, clients: 25, fournisseurs: 5, pieces: 12, tickets: 60, jours: 60 };

const NOMS = ["Tee-shirt", "Chemise", "Pantalon", "Pull", "Veste", "Robe", "Écharpe", "Bonnet", "Sac", "Ceinture", "Bougie", "Mug", "Carnet", "Stylo", "Coussin", "Plaid", "Vase", "Cadre", "Thé", "Café", "Confiture", "Miel", "Biscuits", "Savon", "Crème", "Parfum", "Lampe", "Panier", "Torchon", "Tablier"];
const QUALIF = ["classique", "coton", "lin", "laine", "bio", "artisanal", "imprimé", "uni", "rayé", "vintage", "premium", "nature", "cuivre", "bois", "céramique"];
const COULEURS = ["blanc", "noir", "bleu", "rouge", "vert", "beige", "gris", "rose", "jaune", "marine"];
const FAMILLES = ["Textile", "Accessoires", "Maison", "Épicerie", "Beauté", "Papeterie"];
const PRENOMS = ["Alice", "Bruno", "Chloé", "David", "Emma", "Fabien", "Gaëlle", "Hugo", "Inès", "Julien", "Karine", "Louis", "Manon", "Nicolas", "Océane", "Pierre", "Rose", "Samuel", "Tania", "Victor"];
const NOMS_FAMILLE = ["Martin", "Bernard", "Petit", "Durand", "Leroy", "Moreau", "Simon", "Laurent", "Michel", "Garcia", "Roux", "Fournier", "Girard", "Bonnet", "Mercier"];

/** Générateur pseudo-aléatoire reproductible (même graine = mêmes données). */
function alea(graine: number) {
  let s = graine >>> 0 || 1;
  const r = () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  return { r, entre: (a: number, b: number) => a + Math.floor(r() * (b - a + 1)), un: <T,>(t: readonly T[]) => t[Math.floor(r() * t.length)] };
}
const ean13 = (base12: string) => { const s = [...base12].reduce((a, c, i) => a + Number(c) * (i % 2 ? 3 : 1), 0); return base12 + ((10 - (s % 10)) % 10); };
const jourMoins = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString("fr-CA", { timeZone: FUSEAU }); };
const instant = (n: number, h: number) => { const d = new Date(); d.setDate(d.getDate() - n); d.setHours(h, (h * 7) % 60, 0, 0); return d; };
const maxNum = async (table: typeof schema.purchaseOrders | typeof schema.receptions, tenantId: string) =>
  ((await db.select({ n: sql<number>`coalesce(max(${table.number}), 0)::int` }).from(table).where(eq(table.tenantId, tenantId)))[0]?.n ?? 0);

export async function compterBaseTest(tenantId: string) {
  const P = schema.products, T = schema.customers;
  const [a] = await db.select({ n: sql<number>`count(*)::int` }).from(P).where(and(eq(P.tenantId, tenantId), eq(P.active, true), sql`${P.profile}->>'baseTest' = 'true'`));
  const [t] = await db.select({ n: sql<number>`count(*)::int` }).from(T).where(and(eq(T.tenantId, tenantId), eq(T.closed, false), sql`${T.profile}->>'baseTest' = 'true'`));
  const [v] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.salesDocs).where(and(eq(schema.salesDocs.tenantId, tenantId), eq(schema.salesDocs.note, MARQUE)));
  const [c] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.purchaseOrders).where(and(eq(schema.purchaseOrders.tenantId, tenantId), eq(schema.purchaseOrders.note, MARQUE)));
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.receptions).where(and(eq(schema.receptions.tenantId, tenantId), eq(schema.receptions.deliveryNote, MARQUE)));
  const [f] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.facturesFournisseurs).where(and(eq(schema.facturesFournisseurs.tenantId, tenantId), eq(schema.facturesFournisseurs.note, MARQUE)));
  const [s] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.sales).where(and(eq(schema.sales.tenantId, tenantId), sql`${schema.sales.extra}->>'baseTest' = 'true'`));
  return { articles: a.n, tiers: t.n, piecesVente: v.n, commandes: c.n, receptions: r.n, facturesFournisseurs: f.n, tickets: s.n };
}

export async function alimenterBaseTest(tenant: { id: string; settings: TenantSettings }, user: { id: string; name: string }, o: OptionsBaseTest) {
  const tenantId = tenant.id;
  const A = alea(Date.now() % 100000);
  const lot = String(Date.now()).slice(-5);
  const rapport: string[] = [];

  // 1. Fournisseurs et clients
  const fournisseurs = o.fournisseurs ? await db.insert(schema.customers).values(Array.from({ length: o.fournisseurs }, (_, i) => ({
    tenantId, type: "fournisseur", status: "fournisseur", kind: "entreprise", name: `Fournisseur test ${lot}-${i + 1}`, city: A.un(["Lyon", "Lille", "Nantes", "Bordeaux", "Marseille"]), profile: { baseTest: "true" },
  }))).returning({ id: schema.customers.id, name: schema.customers.name }) : [];
  const clients = o.clients ? await db.insert(schema.customers).values(Array.from({ length: o.clients }, (_, i) => {
    const pro = i % 4 === 0;
    return { tenantId, type: "client", status: "client", kind: pro ? "entreprise" : "particulier", name: pro ? `Société test ${lot}-${i + 1}` : `${A.un(NOMS_FAMILLE)} ${A.un(PRENOMS)} (test)`, phone: `06 ${A.entre(10, 99)} ${A.entre(10, 99)} ${A.entre(10, 99)} ${A.entre(10, 99)}`, profile: { baseTest: "true" } };
  })).returning({ id: schema.customers.id, name: schema.customers.name }) : [];
  rapport.push(`${fournisseurs.length} fournisseur(s), ${clients.length} client(s)`);

  // 2. Articles (stock suivi, prix, PA, famille, catégorie existante, fournisseur principal, code-barres interne)
  const cats = await db.select({ id: schema.categories.id }).from(schema.categories).where(eq(schema.categories.tenantId, tenantId));
  const TVA = [2000, 2000, 2000, 550, 1000];
  const valeurs = Array.from({ length: o.articles }, (_, i) => {
    const vat = A.un(TVA);
    const ttc = A.entre(2, 90) * 100 - A.un([0, 0, 10, 50, 1]);
    const ht = Math.round(ttc / (1 + vat / 10000));
    const pa = Math.round(ht * (0.35 + A.r() * 0.25));
    const four = fournisseurs.length ? fournisseurs[i % fournisseurs.length].name : undefined;
    const sku = `T${lot}${String(i + 1).padStart(4, "0")}`;
    return {
      tenantId, name: `${A.un(NOMS)} ${A.un(QUALIF)} ${A.un(COULEURS)}`, sku, type: "produit", priceCents: ttc, costCents: pa, vatRate: vat, stock: 0, active: true,
      categoryId: cats.length ? cats[i % cats.length].id : null, attributes: {},
      profile: { baseTest: true, famille: FAMILLES[i % FAMILLES.length], ...(four ? { fournisseur: four } : {}), codeBarre: ean13(`20${lot}${String(i + 1).padStart(5, "0")}`), remisableLigne: true, remisablePied: true },
    };
  });
  // Sans nouveaux articles (ex. tickets seuls, GYL 11 déc.) : on vend les articles existants en stock.
  const articles = valeurs.length ? await db.insert(schema.products).values(valeurs).returning()
    : (await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenantId), eq(schema.products.active, true), sql`${schema.products.priceCents} > 0`, sql`${schema.products.stock} >= 3`), limit: 300 })).filter((p) => p.type !== "generique");
  rapport.push(`${valeurs.length} article(s)`);
  const parFourn = new Map<string, typeof articles>();
  for (const a of articles) { const f = String(a.profile.fournisseur ?? ""); parFourn.set(f, [...(parFourn.get(f) ?? []), a]); }

  // 3. Achats : commandes, réceptions (entrées en stock), factures fournisseurs ; dates réparties sur la période.
  let nbC = 0, nbR = 0, nbF = 0;
  for (let k = 0; k < o.pieces && fournisseurs.length; k++) {
    const f = fournisseurs[k % fournisseurs.length];
    const dispo = parFourn.get(f.name) ?? [];
    if (!dispo.length) continue;
    const choix = [...dispo].sort(() => A.r() - 0.5).slice(0, Math.min(dispo.length, A.entre(4, 12)));
    const recul = Math.round(o.jours * (1 - k / Math.max(1, o.pieces))) ;
    const lines: OrderLine[] = choix.map((a) => ({ productId: a.id, name: a.name, qty: A.entre(5, 40), received: 0, unitCostCents: a.costCents }));
    const [cmd] = await db.insert(schema.purchaseOrders).values({ tenantId, number: (await maxNum(schema.purchaseOrders, tenantId)) + 1, supplier: f.name, lines, note: MARQUE, createdBy: user.name, status: "envoyee", createdAt: instant(recul + 3, 9) }).returning();
    nbC++;
    if (k % 4 === 3) continue; // une commande sur quatre reste en attente de réception
    const recues: ReceptionLine[] = lines.map((l) => ({ productId: l.productId, name: l.name, qty: k % 5 === 0 ? Math.max(1, Math.floor(l.qty / 2)) : l.qty, unitCostCents: l.unitCostCents }));
    const num = await enregistrerReception({ tenantId, user, order: cmd, supplier: f.name, deliveryNote: MARQUE, lines: recues, majPrixAchat: false });
    nbR++;
    const quand = instant(recul, 10);
    await db.update(schema.receptions).set({ createdAt: quand }).where(and(eq(schema.receptions.tenantId, tenantId), eq(schema.receptions.number, num)));
    await db.update(schema.stockMovements).set({ createdAt: quand }).where(and(eq(schema.stockMovements.tenantId, tenantId), like(schema.stockMovements.note, `Réception R${String(num).padStart(5, "0")}%`)));
    if (k % 3 === 2) continue; // une réception sur trois reste à facturer
    const rec = await db.query.receptions.findFirst({ where: and(eq(schema.receptions.tenantId, tenantId), eq(schema.receptions.number, num)) });
    if (!rec) continue;
    const fl: FactureFournLine[] = recues.map((l) => ({ productId: l.productId, name: l.name, qty: l.qty, unitCostCents: l.unitCostCents ?? 0, vatRate: articles.find((a) => a.id === l.productId)?.vatRate ?? 2000, receptionId: rec.id }));
    const ht = fl.reduce((s, l) => s + Math.round(l.qty * l.unitCostCents), 0);
    const tva = fl.reduce((s, l) => s + Math.round((l.qty * l.unitCostCents * l.vatRate) / 10000), 0);
    const date = jourMoins(Math.max(0, recul - 2));
    const [n] = await db.select({ n: sql<number>`coalesce(max(${schema.facturesFournisseurs.number}), 0)::int` }).from(schema.facturesFournisseurs).where(and(eq(schema.facturesFournisseurs.tenantId, tenantId), eq(schema.facturesFournisseurs.type, "facture")));
    await db.insert(schema.facturesFournisseurs).values({ tenantId, type: "facture", number: (n?.n ?? 0) + 1, supplier: f.name, supplierRef: `FA-${lot}-${k + 1}`, date, dueDate: jourMoins(Math.max(0, recul - 32)), lines: fl, totalHtCents: ht, totalTvaCents: tva, totalTtcCents: ht + tva, sourceIds: [rec.id], note: MARQUE, createdBy: user.name });
    await db.update(schema.receptions).set({ lines: recues.map((l) => ({ ...l, facture: l.qty })) }).where(eq(schema.receptions.id, rec.id));
    nbF++;
  }
  rapport.push(`${nbC} commande(s) fournisseur, ${nbR} réception(s), ${nbF} facture(s) fournisseur`);

  // Stock relu après les réceptions (les ventes ne prennent que des articles en stock).
  const enStock = articles.length ? await db.select({ id: schema.products.id, stock: schema.products.stock }).from(schema.products).where(inArray(schema.products.id, articles.map((a) => a.id))) : [];
  const stock = new Map(enStock.map((x) => [x.id, x.stock ?? 0]));
  const prendre = (n: number) => {
    const ok = articles.filter((a) => (stock.get(a.id) ?? 0) >= 3);
    return [...ok].sort(() => A.r() - 0.5).slice(0, Math.min(n, ok.length));
  };

  // 4. Vente négoce : devis, commandes, livraisons, factures et un avoir, dates réparties.
  const TYPES_V = ["devis", "commande", "livraison", "facture", "facture", "devis", "commande", "facture"] as const;
  let nbV = 0;
  for (let k = 0; k < o.pieces && clients.length; k++) {
    const type = TYPES_V[k % TYPES_V.length];
    const c = clients[(k * 7) % clients.length];
    const choix = prendre(A.entre(2, 6));
    if (!choix.length) break;
    const lines: NegoceLine[] = choix.map((a) => {
      const qty = A.entre(1, 3);
      if (type === "livraison" || type === "facture") stock.set(a.id, (stock.get(a.id) ?? 0) - qty);
      return { productId: a.id, name: a.name, sku: a.sku, qty, priceCents: Math.round(a.priceCents / (1 + a.vatRate / 10000)), vatRate: a.vatRate, remisePct: A.un([0, 0, 0, 5, 10]) };
    });
    const recul = Math.round(o.jours * (1 - k / Math.max(1, o.pieces)) * 0.8);
    await creerDoc({ tenantId, user, type, customerId: c.id, customerName: c.name, date: jourMoins(recul), lines, note: MARQUE, stock: true });
    nbV++;
    if (k === o.pieces - 1) {
      await creerDoc({ tenantId, user, type: "avoir", customerId: c.id, customerName: c.name, date: jourMoins(0), lines: lines.slice(0, 1), note: MARQUE, stock: false });
      nbV++;
    }
  }
  rapport.push(`${nbV} pièce(s) de vente négoce`);

  // 5. Tickets de caisse (journée du jour ouverte si besoin). Datés d'aujourd'hui : la chaîne d'inaltérabilité n'est pas réécrite.
  let nbT = 0;
  const caisse = caissesFor(tenant.settings).find((c) => !c.unavailable);
  if (o.tickets && caisse && articles.length) {
    const ouverte = await db.query.days.findFirst({ where: and(eq(schema.days.tenantId, tenantId), eq(schema.days.caisseCode, caisse.code), eq(schema.days.status, "open")) });
    if (!ouverte) {
      await db.insert(schema.days).values({ tenantId, caisseCode: caisse.code, caisseLabel: caisse.label, workDate: jourMoins(0), openingFundCents: 15000, sellerName: user.name, openedBy: user.name });
      rapport.push(`journée ouverte sur la caisse ${caisse.label}`);
    }
    const modes = modesPaiement(tenant.settings).filter((m) => ["especes", "cb", "carte"].includes(m.code) || m.type === "carte");
    const codes = (caisse.options?.complements?.paiements?.length ? caisse.options.complements.paiements : (tenant.settings.paymentMethods ?? ["especes", "cb"])) as string[];
    const possibles = modes.map((m) => m.code).filter((c) => codes.includes(c));
    const moyens = possibles.length ? possibles : codes.slice(0, 2);
    for (let k = 0; k < o.tickets; k++) {
      const choix = prendre(A.entre(1, 4));
      if (!choix.length) break;
      const lignes = choix.map((a) => ({ productId: a.id, quantity: A.entre(1, 2) }));
      const total = lignes.reduce((s, l) => s + (articles.find((a) => a.id === l.productId)!.priceCents * l.quantity), 0);
      const mode = moyens[k % moyens.length];
      const client = k % 3 === 0 && clients.length ? clients[k % clients.length].id : null;
      try {
        await recordSale(tenantId, user.id, tenant.settings, {
          // Un ticket sur trois réglé en carte + espèces (paiement multiple), quand les deux sont possibles.
          lines: lignes, payments: k % 3 === 2 && mode !== "especes" && moyens.includes("especes")
            ? [{ method: mode, amountCents: Math.floor(total / 2) }, { method: "especes", amountCents: total - Math.floor(total / 2) }]
            : [{ method: mode, amountCents: mode === "especes" ? Math.ceil(total / 500) * 500 : total }],
          customerId: client, caisseCode: caisse.code, extra: { baseTest: "true" },
        });
        for (const l of lignes) stock.set(l.productId, (stock.get(l.productId) ?? 0) - l.quantity);
        nbT++;
      } catch (e) {
        rapport.push(`ticket ${k + 1} refusé : ${e instanceof Error ? e.message : "erreur"}`);
        break;
      }
    }
  }
  rapport.push(`${nbT} ticket(s) de caisse`);
  await logEvent({ tenantId, userId: user.id, userName: user.name, type: "parametres", message: `Base de test alimentée : ${rapport.join(", ")}` });
  return rapport;
}

/** Retire les données de test : pièces d'achat et de vente, tiers et articles marqués. Les tickets restent ; leurs articles et clients sont désactivés. */
export async function retirerBaseTest(tenantId: string, user: { id: string; name: string }) {
  const P = schema.products, T = schema.customers;
  const v = await db.delete(schema.salesDocs).where(and(eq(schema.salesDocs.tenantId, tenantId), eq(schema.salesDocs.note, MARQUE))).returning({ id: schema.salesDocs.id });
  const f = await db.delete(schema.facturesFournisseurs).where(and(eq(schema.facturesFournisseurs.tenantId, tenantId), eq(schema.facturesFournisseurs.note, MARQUE))).returning({ id: schema.facturesFournisseurs.id });
  const r = await db.delete(schema.receptions).where(and(eq(schema.receptions.tenantId, tenantId), eq(schema.receptions.deliveryNote, MARQUE))).returning({ id: schema.receptions.id });
  const c = await db.delete(schema.purchaseOrders).where(and(eq(schema.purchaseOrders.tenantId, tenantId), eq(schema.purchaseOrders.note, MARQUE))).returning({ id: schema.purchaseOrders.id });
  const arts = await db.select({ id: P.id }).from(P).where(and(eq(P.tenantId, tenantId), eq(P.active, true), sql`${P.profile}->>'baseTest' = 'true'`));
  const vendus = arts.length ? new Set((await db.selectDistinct({ id: schema.saleLines.productId }).from(schema.saleLines).where(inArray(schema.saleLines.productId, arts.map((a) => a.id)))).map((x) => x.id)) : new Set<string | null>();
  const aSuppr = arts.filter((a) => !vendus.has(a.id)).map((a) => a.id);
  const aGarder = arts.filter((a) => vendus.has(a.id)).map((a) => a.id);
  if (aSuppr.length) await db.delete(P).where(inArray(P.id, aSuppr));
  if (aGarder.length) await db.update(P).set({ active: false }).where(inArray(P.id, aGarder));
  const tiers = await db.select({ id: T.id }).from(T).where(and(eq(T.tenantId, tenantId), eq(T.closed, false), sql`${T.profile}->>'baseTest' = 'true'`));
  const avecTicket = tiers.length ? new Set((await db.selectDistinct({ id: schema.sales.customerId }).from(schema.sales).where(inArray(schema.sales.customerId, tiers.map((t) => t.id)))).map((x) => x.id)) : new Set<string | null>();
  const tSuppr = tiers.filter((t) => !avecTicket.has(t.id)).map((t) => t.id);
  const tGarder = tiers.filter((t) => avecTicket.has(t.id)).map((t) => t.id);
  if (tSuppr.length) await db.delete(T).where(inArray(T.id, tSuppr));
  if (tGarder.length) await db.update(T).set({ closed: true }).where(inArray(T.id, tGarder));
  const rapport = [
    `${v.length} pièce(s) de vente, ${c.length} commande(s), ${r.length} réception(s), ${f.length} facture(s) fournisseur supprimées`,
    `${aSuppr.length} article(s) supprimé(s), ${aGarder.length} désactivé(s) (vendus en caisse)`,
    `${tSuppr.length} tiers supprimé(s), ${tGarder.length} clôturé(s) (présents sur des tickets)`,
  ];
  await logEvent({ tenantId, userId: user.id, userName: user.name, type: "parametres", message: `Base de test retirée : ${rapport.join(", ")}` });
  return rapport;
}
