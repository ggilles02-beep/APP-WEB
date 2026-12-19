import { FUSEAU } from "@/lib/fuseau";
import { articlesSuivis, deplacerNumeros, evt } from "./series";
import { flag } from "@/lib/articles";
import { createHash } from "node:crypto";
import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { vatPart } from "./money";
import { reglage } from "./reglages-caisse";
import { arrondiSur, pasCaisse } from "./arrondi";
import { corpsEmpreinte, VERSION_EMPREINTE } from "./empreinte";
import { caissesFor, optionsCaisse, type TenantSettings } from "./metiers";
import { depotCaisse } from "./depots-caisse";
import { prochainNumeroCaisse, enregistrerEmpreinteCaisse } from "./numerotation-caisse";
import { ajusterDepot, principalDe, stockParDepot } from "./transferts";
import { etablissementDeCaisse } from "./depots-caisse";
import { debiterBon } from "./retours";
import { appliquerPromos, instantParis, reglagesPromo, type PromoAppliquee } from "./promotions";
import bcrypt from "bcryptjs";
import { droitsDe, remiseMaxDe } from "./droits";
import { exigence } from "./accord-remise";
import { logEvent } from "./events";
import { libellePaiement } from "./modes-paiement";
import { garantieMoisDe, finGarantie } from "./garanties";

/** Garantie figée sur la ligne vendue : durée, début (jour de la vente) et fin. */
export function garantieLigne(profile: Record<string, unknown>, settings: TenantSettings, date: Date) {
  const mois = garantieMoisDe(profile, settings);
  if (!mois) return {};
  const debut = date.toLocaleDateString("sv-SE", { timeZone: FUSEAU });
  return { garantieMois: mois, garantieDebut: debut, garantieFin: finGarantie(debut, mois) };
}
import { lireGroupes, partagesDe, supplementMax } from "./groupes-options";
import { chargerPromos, estFidele, ligneP } from "./promotions-serveur";

export const saleInput = z.object({
  lines: z
    .array(
      z.object({
        productId: z.uuid(),
        quantity: z.number().positive().max(100000),
        discountCents: z.number().int().min(0).default(0),
        note: z.string().max(200).optional(),
        options: z.string().max(300).optional(), // choix des groupes d'options (bon cuisine)
        supplementCents: z.number().int().min(0).max(100000).optional(), // suppléments des options, par unité
        majorationCents: z.number().int().min(0).max(10000000).optional(), // majoration du prix unitaire saisie en caisse (fiche caisse > Remises)
        serie: z.string().max(60).optional(),
        partTotalCents: z.number().int().min(0).max(100000000).optional(), // part d'une addition séparée : montant TTC exact de la ligne (contrôlé contre le plan de la table)
        vendeur: z.uuid().optional(), // vendeur de la ligne (réglage de caisse « Saisie ligne de ticket »)
      }),
    )
    .min(1, "Le panier est vide"),
  discountCents: z.number().int().min(0).default(0),
  payments: z.array(z.object({ method: z.string(), amountCents: z.number().int().positive(), bon: z.string().max(40).optional() })).min(1),
  customerId: z.uuid().nullable().optional(),
  extra: z.record(z.string(), z.string()).default({}),
  caisseCode: z.string().max(10).optional(),
  accord: z.object({ email: z.string().max(120), password: z.string().max(200) }).optional(), // accord de remise (seuils de la fiche caisse)
});
export type SaleInput = z.input<typeof saleInput>;

/**
 * Enregistre une vente. Les prix sont relus en base (jamais pris du navigateur),
 * le ticket reçoit un numéro séquentiel et une empreinte chaînée à la vente précédente
 * pour rendre toute modification détectable (principe d'inaltérabilité).
 */
/** maxDiscountPct : remise maximale autorisée pour l'utilisateur (Paramètres société > Tarifs et droits). */
export async function recordSale(tenantId: string, userId: string, settings: TenantSettings, raw: unknown, maxDiscountPct = 100, autoriserParts = false) {
  const input = saleInput.parse(raw);

  return db.transaction(async (tx) => {
    // Pas de vente sans journée ouverte sur la caisse (Encaissement > Journée > Ouverture).
    const caisse = caissesFor(settings).find((c) => c.code === input.caisseCode) ?? caissesFor(settings).find((c) => !c.unavailable);
    const day = caisse
      ? await tx.query.days.findFirst({ where: and(eq(schema.days.tenantId, tenantId), eq(schema.days.caisseCode, caisse.code), eq(schema.days.status, "open")) })
      : undefined;
    if (!day) throw new Error(`La journée n'est pas ouverte sur la caisse « ${caisse?.label ?? "?"} ». Ouvre-la dans Encaissement > Journée.`);
    // Réglages de la fiche caisse (onglets Remise et Compléments) : bornent la remise et les modes de paiement de ce poste.
    const OC = optionsCaisse(caisse);
    maxDiscountPct = Math.min(maxDiscountPct, Math.max(OC.remise.ligneMaxPct, OC.remise.ticketMaxPct));
    // Vendeurs (réglage de caisse « Gestion des vendeurs / caissiers ») : identifiants relus en base, jamais pris tels quels.
    const PV = caisse?.prefs.vendeur;
    const demandes = [...new Set([input.extra.vendeur, ...input.lines.map((l) => l.vendeur)].filter((x): x is string => !!x && /^[0-9a-f-]{36}$/.test(x)))];
    const vendeursOk = new Map((demandes.length ? await tx.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(and(eq(schema.users.tenantId, tenantId), eq(schema.users.active, true), inArray(schema.users.id, demandes))) : []).map((u) => [u.id, u.name]));
    const vendeurEntete = input.extra.vendeur && vendeursOk.has(input.extra.vendeur) ? input.extra.vendeur : null;
    if (PV?.obligatoire) {
      if (PV.entete && !vendeurEntete) throw new Error("Choisis le vendeur du ticket : la saisie du vendeur est obligatoire sur cette caisse.");
      if (PV.ligne && input.lines.some((l) => !(l.vendeur && vendeursOk.has(l.vendeur)))) throw new Error("Chaque ligne doit avoir son vendeur : la saisie du vendeur est obligatoire sur cette caisse.");
    }
    const caissierNom = vendeurEntete && vendeurEntete !== userId ? (await tx.select({ name: schema.users.name }).from(schema.users).where(eq(schema.users.id, userId)))[0]?.name : undefined;
    const ids = [...new Set(input.lines.map((l) => l.productId))];
    const prods = await tx
      .select()
      .from(schema.products)
      .where(and(eq(schema.products.tenantId, tenantId), inArray(schema.products.id, ids)));
    const byId = new Map(prods.map((p) => [p.id, p]));
    // Génériques des articles déclinés (rayon, famille… hérités pour les promotions).
    const parentIds = [...new Set(prods.map((p) => p.parentId).filter((x): x is string => !!x && !byId.has(x)))];
    const parents = parentIds.length ? await tx.select().from(schema.products).where(and(eq(schema.products.tenantId, tenantId), inArray(schema.products.id, parentIds))) : [];
    for (const p of parents) byId.set(p.id, p);

    // 1. Lignes brutes (avec remise ligne)
    const lines = input.lines.map((l) => {
      const p = byId.get(l.productId);
      if (!p) throw new Error("Article introuvable");
      // Part d'une addition séparée : quantité décimale et montant exact, seulement par la voie contrôlée (plan de la table).
      if (l.partTotalCents !== undefined) {
        if (!autoriserParts) throw new Error("Montant de ligne imposé non autorisé.");
        const q = Math.round(l.quantity * 1000) / 1000;
        if (q <= 0) throw new Error("Quantité invalide");
        return { p, qty: q, gross: l.partTotalCents, discount: 0, promo: 0, promos: [] as PromoAppliquee[], total: l.partTotalCents, note: l.note?.trim() || null, options: l.options?.trim() || null, prixU: Math.round(l.partTotalCents / q), serie: null as string | null, vendeur: l.vendeur && vendeursOk.has(l.vendeur) ? vendeursOk.get(l.vendeur)! : null, part: true };
      }
      // V6 de l'audit : une quantité décimale est refusée (jamais arrondie sans prévenir), sauf pour un article au poids.
      if (p.type !== "poids" && !Number.isInteger(l.quantity)) throw new Error(`« ${p.name} » se vend à l'unité : la quantité ${String(l.quantity).replace(".", ",")} n'est pas acceptée.`);
      const qty = p.type === "poids" ? Math.round(l.quantity * 1000) / 1000 : l.quantity;
      if (qty <= 0) throw new Error("Quantité invalide");
      const supp = l.supplementCents ?? 0;
      if (supp > 0 && supp > supplementMax(lireGroupes(p.profile.groupesOptions, partagesDe(settings)))) throw new Error(`« ${p.name} » : supplément d'options non valide`);
      const maj = l.majorationCents ?? 0;
      if (maj > 0 && (reglage<boolean>(caisse?.prefs, "majoration") !== true || maj > p.priceCents)) throw new Error(`« ${p.name} » : majoration de prix non autorisée`);
      const prixU = p.priceCents + supp + maj;
      const gross = Math.round(prixU * qty);
      const discount = Math.min(l.discountCents, gross);
      if (discount > 0 && !flag(p.profile, "remisableLigne")) throw new Error(`« ${p.name} » n'accepte pas de remise sur la ligne`);
      return { p, qty, gross, discount, promo: 0, promos: [] as PromoAppliquee[], total: gross - discount, note: l.note?.trim() || null, options: l.options?.trim() || null, prixU, serie: l.serie?.trim().toUpperCase() || null, vendeur: l.vendeur && vendeursOk.has(l.vendeur) ? vendeursOk.get(l.vendeur)! : null, part: false };
    });

    // V7 de l'audit : « Vente sans stock : bloquer » est aussi contrôlé ici, sur le stock du dépôt de la caisse.
    if (OC.gestion.stockNegatif === "bloquer" && caisse) {
      const depot = depotCaisse(settings, caisse);
      const demandes = new Map<string, { qty: number; nom: string }>();
      for (const l of lines) if (l.p.stock !== null) demandes.set(l.p.id, { qty: (demandes.get(l.p.id)?.qty ?? 0) + l.qty, nom: l.p.name });
      if (demandes.size) {
        const parDepot = await stockParDepot(tenantId, settings, [...demandes.keys()]);
        for (const [id, d] of demandes) {
          const dispo = parDepot.get(id)?.get(depot) ?? 0;
          if (d.qty > dispo) throw new Error(`« ${d.nom} » : stock insuffisant dans le dépôt de la caisse (${String(dispo).replace(".", ",")} disponible), vente bloquée.`);
        }
      }
    }

    // 1 bis. Promotions (GYL 10 déc.) : recalculées ici, le navigateur n'affiche qu'une estimation.
    //   Promotions de ligne sur le prix de base, puis remise manuelle de la ligne, puis promotions sur le total.
    const reglages = reglagesPromo(settings.company);
    const promosDef = reglages.actif ? await chargerPromos(tenantId, { actives: true, tx }) : [];
    const avecParts = lines.some((l) => l.part);
    if (avecParts && (input.discountCents > 0 || promosDef.length)) throw new Error("Addition séparée : impossible avec des promotions actives ou une remise sur le total (elle est déjà répartie dans les parts).");
    if (promosDef.length) {
      const client = input.customerId
        ? await tx.query.customers.findFirst({ where: and(eq(schema.customers.id, input.customerId), eq(schema.customers.tenantId, tenantId), eq(schema.customers.type, "client")) })
        : undefined;
      const res = appliquerPromos(
        promosDef,
        lines.map((l, i) => ligneP(String(i), l.p, l.p.parentId ? byId.get(l.p.parentId) : null, l.qty, l.discount)),
        { instant: instantParis(), etablissement: caisse ? etablissementDeCaisse(settings, caisse) : "", depot: caisse ? depotCaisse(settings, caisse) : "", client: client ? { id: client.id, fidele: estFidele(client, reglages) } : null },
        reglages,
      );
      lines.forEach((l, i) => {
        const r = res.lignes[String(i)];
        if (!reglages.remiseManuelle && r.ligneCents > 0 && l.discount > 0) throw new Error(`« ${l.p.name} » est en promotion : pas de remise manuelle en plus`);
        l.promo = r.cents;
        l.promos = r.promos;
        l.discount = r.manuelCents;
        l.total = l.gross - l.promo - l.discount;
      });
    }
    // Numéros de série : obligatoires pour les articles suivis (une ligne par numéro), et pas déjà vendus.
    const suivis = settings.modules.series ? await articlesSuivis(tx, tenantId, lines.map((l) => l.p.id)) : new Set<string>();
    for (const l of lines) {
      if (!suivis.has(l.p.id)) continue;
      if (!l.serie) throw new Error(`Numéro de série obligatoire pour « ${l.p.name} »`);
      if (l.qty !== 1) throw new Error(`« ${l.p.name} » : une ligne par numéro de série (quantité 1)`);
      const [deja] = await tx.select({ statut: schema.numerosSerie.statut }).from(schema.numerosSerie).where(and(eq(schema.numerosSerie.tenantId, tenantId), eq(schema.numerosSerie.productId, l.p.id), eq(schema.numerosSerie.numero, l.serie)));
      if (deja?.statut === "vendu") throw new Error(`Le numéro de série ${l.serie} est déjà vendu`);
    }
    if (new Set(lines.filter((l) => l.serie).map((l) => `${l.p.id}|${l.serie}`)).size !== lines.filter((l) => l.serie).length) throw new Error("Numéro de série en double sur le ticket");

    // 2. Remise globale répartie au prorata (pour un calcul de TVA juste),
    //    seulement sur les articles « remisables en pied de ticket ».
    const surRemisees = reglage<boolean>(caisse?.prefs, "remisePiedSurRemisees") !== false; // fiche caisse > Remises : sinon les lignes déjà remisées à la main sont exclues
    const eligible = lines.filter((l) => flag(l.p.profile, "remisablePied") && (reglages.remiseManuelle || !l.promos.length) && (surRemisees || l.discount === 0));
    const subtotal = eligible.reduce((s, l) => s + l.total, 0);
    if (input.discountCents > 0 && !eligible.length) throw new Error("Aucun article de ce ticket n'accepte de remise sur le total");
    const globalDiscount = Math.min(input.discountCents, subtotal);
    let remaining = globalDiscount;
    eligible.forEach((l, i) => {
      const share = i === eligible.length - 1 ? remaining : Math.round((globalDiscount * l.total) / (subtotal || 1));
      const applied = Math.min(share, l.total, remaining);
      l.discount += applied;
      l.total -= applied;
      remaining -= applied;
    });
    // Contrôles des remises manuelles seulement (les promotions n'entrent pas dans le maximum du vendeur ni de l'article).
    type Besoin = { niveau: "responsable" | "gerant"; pct: number };
    let besoin = null as Besoin | null;
    for (const l of lines) {
      if (l.discount > 0 && l.gross > 0) {
        const ex = exigence(caisse?.prefs, maxDiscountPct, l.discount, l.gross);
        if (ex.niveau === "refus") throw new Error(maxDiscountPct <= 0 && !caisse?.prefs.reglages?.seuil2 ? "Tu n'as pas le droit de faire des remises" : `Remise supérieure au maximum autorisé (${ex.max} %)`);
        if (ex.niveau !== "libre") {
          const pct = (l.discount * 100) / l.gross;
          const avant = besoin as Besoin | null;
          besoin = { niveau: avant?.niveau === "gerant" || ex.niveau === "gerant" ? "gerant" : "responsable", pct: Math.max(pct, avant?.pct ?? 0) };
        }
      }
      // Remise maximale fixée dans la fiche article (onglet Tarification).
      const max = typeof l.p.profile.remiseMax === "number" ? l.p.profile.remiseMax : null;
      if (max != null && l.discount * 100 > l.gross * max + 1) throw new Error(`Remise sur « ${l.p.name} » supérieure à son maximum (${max} %)`);
    }
    // Remise au-dessus de la limite du vendeur mais dans un palier de la fiche caisse : accord d'une autre personne, relu ici.
    if (besoin) {
      const a = input.accord;
      const exigeTexte = besoin.niveau === "gerant" ? "d'un gérant" : "d'un responsable";
      if (!a?.email || !a.password) throw new Error(`Cette remise (${Math.round(besoin.pct * 10) / 10} %) demande l'accord ${exigeTexte}.`);
      const u = await tx.query.users.findFirst({ where: and(eq(schema.users.tenantId, tenantId), eq(schema.users.email, a.email.toLowerCase().trim()), eq(schema.users.active, true)) });
      if (!u || !(await bcrypt.compare(a.password, u.passwordHash))) throw new Error("Accord refusé : identifiant ou mot de passe incorrect.");
      if (u.id === userId) throw new Error("L'accord doit venir d'une autre personne que le vendeur.");
      const dr = droitsDe({ id: u.id, role: u.role }, settings, "");
      const ok = besoin.niveau === "gerant" ? dr.gerant : remiseMaxDe(dr) >= besoin.pct;
      if (!ok) throw new Error(`Accord refusé : ${u.name} n'a pas le droit d'accorder cette remise (${exigeTexte} est demandé).`);
      input.extra = { ...input.extra, accordRemise: `${u.name} (${Math.round(besoin.pct * 10) / 10} %)` };
      await logEvent({ tenantId, userId: u.id, userName: u.name, type: "remise", message: `Accord de remise de ${Math.round(besoin.pct * 10) / 10} % donné par ${u.name} (${besoin.niveau === "gerant" ? "gérant" : "responsable"}) à la caisse « ${caisse?.label ?? "?"} »` });
    }

    const total = lines.reduce((s, l) => s + l.total, 0);
    const vat = lines.reduce((s, l) => s + vatPart(l.total, l.p.vatRate), 0);

    // 3. Paiements : seul l'espèces peut dépasser (rendu de monnaie)
    // Retrait d'une réservation (GYL 16 déc.) : les arrhes déjà versées se déduisent par le règlement « arrhes » (ni espèces ni encaissement du jour : elles ont été encaissées par l'opération de versement).
    const resaId = input.extra.reservationId && /^[0-9a-f-]{36}$/.test(input.extra.reservationId) ? input.extra.reservationId : "";
    delete input.extra.reservationId;
    let resaRetrait: { id: string; arrhes: number; utilise: number } | null = null;
    const arrhesPay = input.payments.filter((p) => p.method === "arrhes").reduce((s, p) => s + p.amountCents, 0);
    if (resaId) {
      const [r] = await tx.select().from(schema.reservationsClients).where(and(eq(schema.reservationsClients.id, resaId), eq(schema.reservationsClients.tenantId, tenantId))).for("update");
      if (!r) throw new Error("Réservation introuvable.");
      if (r.status !== "active") throw new Error("Cette réservation n'est plus active (retirée, annulée ou expirée).");
      const attendu = r.arrhesSort ? 0 : Math.min(r.arrhesCents, total);
      if (arrhesPay > attendu) throw new Error("Les arrhes déduites dépassent les arrhes versées.");
      if (arrhesPay < attendu) throw new Error(`Le client a versé ${(r.arrhesCents / 100).toFixed(2).replace(".", ",")} € d'arrhes : elles doivent être déduites du règlement.`);
      resaRetrait = { id: r.id, arrhes: r.arrhesCents, utilise: arrhesPay };
      input.extra = { ...input.extra, reservation: `R-${String(r.number).padStart(6, "0")}`, ...(arrhesPay ? { arrhes: String(arrhesPay) } : {}) };
    } else if (arrhesPay) throw new Error("Règlement « arrhes » sans réservation.");
    for (const pay of input.payments) {
      if (pay.method === "arrhes") continue;
      if (!settings.paymentMethods.includes(pay.method)) throw new Error("Moyen de paiement non autorisé");
      if (OC.complements.paiements.length && !OC.complements.paiements.includes(pay.method)) throw new Error("Moyen de paiement non accepté sur cette caisse");
    }
    const paid = input.payments.reduce((s, p) => s + p.amountCents, 0);
    // Mode de règlement qui peut dépasser le total (rendu de monnaie) : espèces par défaut, réglable dans la fiche caisse (Préférences).
    const modeRendu = caisse && settings.paymentMethods.includes(caisse.prefs.paiement.rendu) ? caisse.prefs.paiement.rendu : "especes";
    // Arrondi des espèces (fiche caisse > Remises) : sur la part espèces seulement ; le total du ticket reste exact.
    const especesBrut = input.payments.filter((p) => p.method === modeRendu).reduce((s, p) => s + p.amountCents, 0);
    const arrondi = especesBrut > 0 ? arrondiSur(total - (paid - especesBrut), pasCaisse(caisse?.prefs)) : 0;
    if (arrondi) input.extra = { ...input.extra, arrondi: String(arrondi) };
    if (paid < total + arrondi) throw new Error("Le montant payé est insuffisant");
    let change = paid - total - arrondi;
    const nonCash = input.payments.filter((p) => p.method !== modeRendu).reduce((s, p) => s + p.amountCents, 0);
    if (nonCash > total) throw new Error(`Seul un paiement « ${libellePaiement(settings, modeRendu)} » peut dépasser le total`);
    const payments = input.payments.map((p) => {
      if (p.method === modeRendu && change > 0) {
        const keep = Math.max(0, p.amountCents - change);
        change -= p.amountCents - keep;
        return { ...p, amountCents: keep };
      }
      return p;
    }).filter((p) => p.amountCents > 0);

    // C7 de l'audit : le règlement « avoir » consomme un bon d'avoir réel (numéro, solde, validité).
    const bonsUtilises: string[] = [];
    for (const p of payments) if (p.method === "avoir") bonsUtilises.push(`${await debiterBon(tx, tenantId, p.bon ?? "", p.amountCents)}:${p.amountCents}`);
    if (bonsUtilises.length) input.extra = { ...input.extra, bons: bonsUtilises.join(",") };

    let customerId = input.customerId ?? null;
    if (customerId) {
      const c = await tx.query.customers.findFirst({
        where: and(eq(schema.customers.id, customerId), eq(schema.customers.tenantId, tenantId), eq(schema.customers.type, "client")),
      });
      if (!c) customerId = null;
      else if (input.extra.livraison && caisse && reglage<boolean>(caisse.prefs, "livrerAdresse")) {
        const pr = (c.profile ?? {}) as Record<string, string>;
        if (!pr.address1) await tx.update(schema.customers).set({ profile: { ...pr, address1: input.extra.livraison } }).where(eq(schema.customers.id, c.id));
      }
    }

    // Fidélité : points gagnés si un client est associé
    const loyalty = settings.loyalty;
    // Seuls les articles « utilisables pour la fidélité » rapportent des points.
    const loyaltyBase = lines.filter((l) => flag(l.p.profile, "fidelite")).reduce((s, l) => s + l.total, 0);
    const points = customerId && loyalty?.enabled ? Math.floor((loyaltyBase / 100) * loyalty.pointsPerEuro) : 0;
    if (points > 0) {
      input.extra = { ...input.extra, points: String(points) };
      await tx
        .update(schema.customers)
        .set({ loyaltyPoints: sql`${schema.customers.loyaltyPoints} + ${points}` })
        .where(eq(schema.customers.id, customerId!));
    }

    // 4. Numéro séquentiel + empreinte chaînée (verrouille la ligne du commerce)
    const [counter] = await tx
      .update(schema.tenants)
      .set({ lastSaleNumber: sql`${schema.tenants.lastSaleNumber} + 1` })
      .where(eq(schema.tenants.id, tenantId))
      .returning({ number: schema.tenants.lastSaleNumber, prevHash: schema.tenants.lastSaleHash });
    const codeCaisse = caisse?.code ?? "";
    const sc = await prochainNumeroCaisse(tx, tenantId, codeCaisse);
    const createdAt = new Date();
    const hash = createHash("sha256")
      .update(corpsEmpreinte(
        { prev: sc.prev, tenantId, caisse: codeCaisse, number: sc.n, total, vat, at: createdAt.toISOString(), lines: lines.map((l) => [l.p.id, l.qty, l.total]) },
        { customer: customerId, arrondi: Number(input.extra.arrondi) || 0, payments: payments.map((p) => [p.method, p.amountCents]) },
      ))
      .digest("hex");

    const [sale] = await tx
      .insert(schema.sales)
      .values({
        tenantId,
        number: counter.number,
        caisse: codeCaisse,
        caisseNumber: sc.n,
        prevHash: sc.prev,
        hashVersion: VERSION_EMPREINTE,
        userId: vendeurEntete ?? userId,
        customerId,
        totalCents: total,
        discountCents: lines.reduce((s, l) => s + l.discount + l.promo, 0),
        vatCents: vat,
        // Dépôt de la caisse (GYL 10 déc.) : la vente sort de ce dépôt ; l'annulation y remet le stock.
        extra: { ...Object.fromEntries(Object.entries(input.extra).filter(([k]) => k !== "vendeur")), ...(vendeurEntete ? { vendeur: vendeurEntete, vendeurNom: vendeursOk.get(vendeurEntete)!, ...(caissierNom ? { caissier: caissierNom } : {}) } : {}), ...(caisse ? { depot: depotCaisse(settings, caisse), etablissement: etablissementDeCaisse(settings, caisse) } : {}) },
        hash,
        dayId: day.id,
        createdAt,
      })
      .returning();
    await enregistrerEmpreinteCaisse(tx, tenantId, codeCaisse, hash);

    await tx.insert(schema.saleLines).values(
      lines.map((l) => ({
        saleId: sale.id,
        productId: l.p.id,
        label: l.p.name,
        quantity: l.qty,
        unitPriceCents: l.prixU,
        vatRate: l.p.vatRate,
        discountCents: l.discount + l.promo,
        totalCents: l.total,
        note: l.serie ? [l.note, `N° de série ${l.serie}`].filter(Boolean).join(" — ") : l.note,
        options: l.options,
        seller: l.vendeur,
        ...garantieLigne(l.p.profile, settings, createdAt),
        promos: l.promos.length ? l.promos : null,
      })),
    );
    await tx.insert(schema.payments).values(payments.map((p) => ({ method: p.method, amountCents: p.amountCents, saleId: sale.id })));
    if (resaRetrait) {
      await tx.update(schema.reservationsClients).set({ status: "retiree", saleId: sale.id, arrhesSort: resaRetrait.arrhes > 0 ? "imputees" : null, updatedAt: new Date() }).where(eq(schema.reservationsClients.id, resaRetrait.id));
      await logEvent({ tenantId, userId, userName: input.extra.vendeur ?? "", type: "reservation", message: `Réservation ${input.extra.reservation} retirée : ticket N° ${sale.number}${resaRetrait.utilise ? `, arrhes ${(resaRetrait.utilise / 100).toFixed(2).replace(".", ",")} € déduites` : ""}${resaRetrait.arrhes > resaRetrait.utilise ? ` (reste ${((resaRetrait.arrhes - resaRetrait.utilise) / 100).toFixed(2).replace(".", ",")} € d'arrhes à rembourser)` : ""}` });
    }
    for (const l of lines) if (l.serie && suivis.has(l.p.id)) await deplacerNumeros(tx, tenantId, l.p.id, [l.serie], { statut: "vendu", saleId: sale.id, customerId }, evt("vente", `Ticket N° ${sale.number}`, undefined, "Vente en caisse"), true);

    if (settings.modules.stock) {
      for (const l of lines) {
        if (l.p.stock !== null) {
          const [after] = await tx
            .update(schema.products)
            .set({ stock: sql`${schema.products.stock} - ${l.qty}` })
            .where(eq(schema.products.id, l.p.id))
            .returning({ stock: schema.products.stock });
          if (caisse) await ajusterDepot(tx, tenantId, principalDe(settings), l.p.id, depotCaisse(settings, caisse), -l.qty);
          await tx.insert(schema.stockMovements).values({
            tenantId, productId: l.p.id, type: "vente", quantity: -l.qty, stockAfter: after.stock,
            saleId: sale.id, userId, note: `Ticket N° ${sale.number}`,
          });
        }
      }
    }
    return { id: sale.id, number: sale.number, total, change: paid - total };
  });
}

/** Totaux des ventes non clôturées (pour le Z de caisse). */
/** Avec dayId : totaux des ventes d'une journée de caisse (fermeture de journée). */
export async function openTotals(tenantId: string, dayId?: string) {
  const open = await db
    .select({ id: schema.sales.id, total: schema.sales.totalCents })
    .from(schema.sales)
    .where(and(eq(schema.sales.tenantId, tenantId), dayId ? eq(schema.sales.dayId, dayId) : isNull(schema.sales.closureId)));
  const ids = open.map((s) => s.id);
  const byPayment: Record<string, number> = {};
  const byVat: Record<string, { ht: number; tva: number; ttc: number }> = {};
  if (ids.length) {
    const pays = await db
      .select({ method: schema.payments.method, sum: sql<number>`sum(${schema.payments.amountCents})::int` })
      .from(schema.payments)
      .where(inArray(schema.payments.saleId, ids))
      .groupBy(schema.payments.method);
    for (const p of pays) byPayment[p.method] = p.sum;
    const lines = await db
      .select({ rate: schema.saleLines.vatRate, total: schema.saleLines.totalCents })
      .from(schema.saleLines)
      .where(inArray(schema.saleLines.saleId, ids));
    for (const l of lines) {
      const k = String(l.rate);
      byVat[k] ??= { ht: 0, tva: 0, ttc: 0 };
      const tva = vatPart(l.total, l.rate);
      byVat[k].ttc += l.total;
      byVat[k].tva += tva;
      byVat[k].ht += l.total - tva;
    }
  }
  return {
    ids,
    salesCount: ids.length,
    totalCents: open.reduce((s, o) => s + o.total, 0),
    byPayment,
    byVat,
  };
}

/**
 * Annule un ticket en créant un ticket d'annulation (montants négatifs) chaîné comme les autres.
 * Le ticket d'origine n'est jamais modifié ni supprimé.
 */
export async function cancelSale(tenantId: string, userId: string, saleId: string, reason: string, settings?: TenantSettings) {
  return db.transaction((tx) => cancelSaleTx(tx, tenantId, userId, saleId, reason, settings));
}

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
/** Corps de l'annulation, rejouable dans la transaction d'un autre traitement (remplacement d'un ticket). */
export async function cancelSaleTx(tx: Tx, tenantId: string, userId: string, saleId: string, reason: string, settings?: TenantSettings) {
  {
    const original = await tx.query.sales.findFirst({
      where: and(eq(schema.sales.id, saleId), eq(schema.sales.tenantId, tenantId)),
    });
    if (!original) throw new Error("Ticket introuvable");
    if (original.cancelsSaleId) throw new Error("Ce ticket est déjà un ticket d'annulation");
    const already = await tx.query.sales.findFirst({
      where: and(eq(schema.sales.tenantId, tenantId), eq(schema.sales.cancelsSaleId, saleId)),
    });
    if (already) throw new Error(`Ce ticket a déjà été annulé (ticket N° ${already.number})`);

    // Le ticket d'annulation entre dans la journée OUVERTE de la caisse du ticket d'origine (le tiroir est
    // compté dans cette journée) ; sans journée ouverte, l'annulation est refusée.
    const jourOrigine = original.dayId ? await tx.query.days.findFirst({ where: eq(schema.days.id, original.dayId) }) : undefined;
    const jourOuvert = jourOrigine
      ? jourOrigine.status === "open"
        ? jourOrigine
        : await tx.query.days.findFirst({ where: and(eq(schema.days.tenantId, tenantId), eq(schema.days.caisseCode, jourOrigine.caisseCode), eq(schema.days.status, "open")) })
      : undefined;
    if (!jourOuvert) throw new Error("Aucune journée ouverte sur la caisse de ce ticket : ouvre la journée (Encaissement > Journée) avant d'annuler.");

    const lines = await tx.query.saleLines.findMany({ where: eq(schema.saleLines.saleId, saleId) });
    const points = Number(original.extra.points ?? 0);
    if (points > 0 && original.customerId) {
      await tx
        .update(schema.customers)
        .set({ loyaltyPoints: sql`greatest(0, ${schema.customers.loyaltyPoints} - ${points})` })
        .where(eq(schema.customers.id, original.customerId));
    }
    // Bons d'avoir utilisés pour ce ticket : leur solde est rétabli par l'annulation.
    for (const part of String(original.extra.bons ?? "").split(",").filter(Boolean)) {
      const [code, montant] = part.split(":");
      await tx.update(schema.bons).set({ balanceCents: sql`${schema.bons.balanceCents} + ${Number(montant) || 0}` }).where(and(eq(schema.bons.tenantId, tenantId), eq(schema.bons.code, code)));
    }
    const pays = await tx.query.payments.findMany({ where: eq(schema.payments.saleId, saleId) });
    // Numéros de série vendus sur ce ticket : ils reviennent en stock.
    const vendus = await tx.select().from(schema.numerosSerie).where(and(eq(schema.numerosSerie.tenantId, tenantId), eq(schema.numerosSerie.saleId, saleId)));
    for (const v of vendus) await deplacerNumeros(tx, tenantId, v.productId, [v.numero], { statut: "stock", saleId: null, customerId: null }, evt("annulation", `Ticket N° ${original.number}`, undefined, reason || "Annulation du ticket"));

    const [counter] = await tx
      .update(schema.tenants)
      .set({ lastSaleNumber: sql`${schema.tenants.lastSaleNumber} + 1` })
      .where(eq(schema.tenants.id, tenantId))
      .returning({ number: schema.tenants.lastSaleNumber, prevHash: schema.tenants.lastSaleHash });
    const codeCaisse = jourOuvert.caisseCode ?? "";
    const sc = await prochainNumeroCaisse(tx, tenantId, codeCaisse);
    const createdAt = new Date();
    const total = -original.totalCents;
    const vat = -original.vatCents;
    const hash = createHash("sha256")
      .update(corpsEmpreinte(
        { prev: sc.prev, tenantId, caisse: codeCaisse, number: sc.n, total, vat, at: createdAt.toISOString(), cancels: original.number, lines: lines.map((l) => [l.productId, -l.quantity, -l.totalCents]) },
        { customer: original.customerId, arrondi: Number(original.extra.arrondi) || 0, payments: pays.map((p) => [p.method, -p.amountCents]) },
      ))
      .digest("hex");

    const [sale] = await tx
      .insert(schema.sales)
      .values({
        tenantId,
        number: counter.number,
        caisse: codeCaisse,
        caisseNumber: sc.n,
        prevHash: sc.prev,
        hashVersion: VERSION_EMPREINTE,
        userId,
        customerId: original.customerId,
        cancelsSaleId: original.id,
        totalCents: total,
        discountCents: -original.discountCents,
        vatCents: vat,
        extra: { ...Object.fromEntries(Object.entries(original.extra).filter(([k]) => k !== "points")), annulation: `Ticket N° ${original.number}`, ...(reason ? { motif: reason } : {}) },
        hash,
        dayId: jourOuvert.id,
        createdAt,
      })
      .returning();
    await enregistrerEmpreinteCaisse(tx, tenantId, codeCaisse, hash);
    if (lines.length) {
      await tx.insert(schema.saleLines).values(
        lines.map((l) => ({
          saleId: sale.id,
          productId: l.productId,
          label: l.label,
          quantity: -l.quantity,
          unitPriceCents: l.unitPriceCents,
          vatRate: l.vatRate,
          discountCents: -l.discountCents,
          totalCents: -l.totalCents,
          note: l.note,
          promos: l.promos ? l.promos.map((x) => ({ ...x, cents: -x.cents })) : null,
        })),
      );
    }
    if (pays.length) {
      await tx.insert(schema.payments).values(pays.map((p) => ({ saleId: sale.id, method: p.method, amountCents: -p.amountCents })));
    }
    // Remise en stock
    for (const l of lines) {
      if (!l.productId) continue;
      const [after] = await tx
        .update(schema.products)
        .set({ stock: sql`${schema.products.stock} + ${l.quantity}` })
        .where(and(eq(schema.products.id, l.productId), isNotNull(schema.products.stock)))
        .returning({ stock: schema.products.stock });
      if (after && settings && original.extra.depot) await ajusterDepot(tx, tenantId, principalDe(settings), l.productId, original.extra.depot, l.quantity);
      if (after) {
        await tx.insert(schema.stockMovements).values({
          tenantId, productId: l.productId, type: "annulation", quantity: l.quantity, stockAfter: after.stock,
          saleId: sale.id, userId, note: `Annulation du ticket N° ${original.number}`,
        });
      }
    }
    return sale;
  }
}
