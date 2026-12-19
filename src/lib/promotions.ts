import { FUSEAU } from "@/lib/fuseau";
// Promotions de la vente détail (GYL 10 déc., niveau C) : moteur de calcul commun à la caisse (affichage)
// et au serveur (recordSale, qui fait foi). Aucun accès à la base ici : le fichier sert aussi dans le navigateur.

export type TypePromo = "pct" | "montant" | "prix" | "prixArticle" | "xpoury" | "lot" | "total";
export type CiblePromo = "tous" | "articles" | "categorie" | "famille" | "rayon" | "marque" | "fournisseur" | "collection";
export type ClientsPromo = "tous" | "identifies" | "fideles";

export const TYPES_PROMO: Record<TypePromo, { label: string; court: string }> = {
  pct: { label: "Remise en %", court: "Remise %" },
  montant: { label: "Remise en € par article", court: "Remise €" },
  prix: { label: "Prix promotionnel", court: "Prix promo" },
  prixArticle: { label: "Prix promotionnel par article", court: "Prix par article" },
  xpoury: { label: "X achetés, Y payés (ex. 3 pour 2)", court: "X pour Y" },
  lot: { label: "Lot à prix fixe (ex. 3 pour 10 €)", court: "Lot" },
  total: { label: "Remise sur le total du ticket", court: "Sur le total" },
};
export const CIBLES_PROMO: Record<CiblePromo, string> = {
  tous: "Tous les articles", articles: "Articles choisis", categorie: "Catégories (caisse)", famille: "Familles", rayon: "Rayons", marque: "Marques", fournisseur: "Fournisseurs", collection: "Collections",
};
export const CLIENTS_PROMO: Record<ClientsPromo, string> = { tous: "Tous les clients", identifies: "Clients identifiés sur le ticket", fideles: "Clients fidèles seulement" };
export const JOURS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];

export type RegleP = {
  type: TypePromo;
  /** pct : 20 = 20 % ; montant : centimes par article (par kg au poids) ; prix : prix TTC promotionnel en centimes ; total : % ou centimes (totalMode). */
  valeur: number;
  totalMode?: "pct" | "montant";
  /** total : montant minimal des articles concernés (TTC, centimes). */
  seuilCents?: number;
  acheter?: number; payer?: number;
  lotQte?: number; lotPrixCents?: number;
  cible: CiblePromo; valeurs: string[];
  /** 1 = lundi … 7 = dimanche ; vide = tous les jours. */
  jours: number[];
  /** Happy hour : « HH:MM » ; une fin avant le début passe minuit. */
  heureDebut?: string; heureFin?: string;
  etablissements: string[];
  /** Dépôts (codes) qui font la promotion ; vide = tous les dépôts des établissements choisis (GYL 10 déc.). */
  depots: string[];
  /** prixArticle : prix TTC promotionnel de chaque article choisi (centimes), par identifiant d'article. */
  prixArticles?: Record<string, number>;
  clients: ClientsPromo;
  cumulable: boolean;
  priorite: number;
  /** Remise maximale accordée par ticket pour cette promotion (centimes). */
  plafondCents?: number;
  /** Quantité maximale remisée par ticket. */
  quantiteMax?: number;
};
export type PromoDef = { id: string; number: number; nom: string; actif: boolean; debut: string | null; fin: string | null; regle: RegleP };

/** Paramétrage général (Paramètres › Commercial › Promotions). */
export type ReglagesPromo = {
  actif: boolean;
  /** Cumul des promotions marquées « cumulables » ; sinon une seule promotion par article (la plus avantageuse). */
  cumul: boolean;
  /** Remise manuelle permise sur un article déjà en promotion. */
  remiseManuelle: boolean;
  /** Ticket : nom de la promotion sous l'article, et total des économies. */
  ticketDetail: boolean;
  ticketEconomie: boolean;
  /** Client fidèle : titulaire d'une carte de fidélité, ou client ayant des points. */
  fideles: "carte" | "points";
  /** Étiquettes : prix barré et prix promotionnel pour les articles en promotion. */
  etiquettesPromo: boolean;
};
export const REGLAGES_PROMO_DEFAUT: ReglagesPromo = { actif: true, cumul: false, remiseManuelle: true, ticketDetail: true, ticketEconomie: true, fideles: "carte", etiquettesPromo: true };
export function reglagesPromo(company: Record<string, unknown> | undefined): ReglagesPromo {
  const r = (company?.promotions ?? {}) as Partial<ReglagesPromo>;
  return { ...REGLAGES_PROMO_DEFAUT, ...Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined && v !== null)) } as ReglagesPromo;
}

export const reglePropre = (x: unknown): RegleP => {
  const r = (x ?? {}) as Partial<RegleP>;
  const n = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);
  const type = (r.type && r.type in TYPES_PROMO ? r.type : "pct") as TypePromo;
  const prixArticles = type === "prixArticle" && r.prixArticles && typeof r.prixArticles === "object"
    ? Object.fromEntries(Object.entries(r.prixArticles).filter(([, v]) => typeof v === "number" && v > 0).map(([k, v]) => [k, Math.round(v)]))
    : undefined;
  return {
    type, valeur: n(r.valeur), totalMode: r.totalMode === "montant" ? "montant" : "pct", seuilCents: n(r.seuilCents),
    acheter: Math.max(1, Math.round(n(r.acheter, 3))), payer: Math.max(0, Math.round(n(r.payer, 2))),
    lotQte: Math.max(1, Math.round(n(r.lotQte, 3))), lotPrixCents: n(r.lotPrixCents),
    cible: type === "prixArticle" ? "articles" : ((r.cible && r.cible in CIBLES_PROMO ? r.cible : "tous") as CiblePromo),
    valeurs: type === "prixArticle" ? Object.keys(prixArticles ?? {}) : Array.isArray(r.valeurs) ? r.valeurs.map(String) : [],
    prixArticles,
    jours: Array.isArray(r.jours) ? r.jours.map(Number).filter((j) => j >= 1 && j <= 7) : [],
    heureDebut: /^\d\d:\d\d$/.test(r.heureDebut ?? "") ? r.heureDebut : undefined, heureFin: /^\d\d:\d\d$/.test(r.heureFin ?? "") ? r.heureFin : undefined,
    etablissements: Array.isArray(r.etablissements) ? r.etablissements.map(String) : [],
    depots: Array.isArray(r.depots) ? r.depots.map(String) : [],
    clients: (r.clients && r.clients in CLIENTS_PROMO ? r.clients : "tous") as ClientsPromo,
    cumulable: r.cumulable === true, priorite: Math.round(n(r.priorite)),
    plafondCents: n(r.plafondCents) > 0 ? n(r.plafondCents) : undefined, quantiteMax: n(r.quantiteMax) > 0 ? Math.round(n(r.quantiteMax)) : undefined,
  };
};

const eur = (c: number) => (c / 100).toFixed(2).replace(".", ",") + " €";
/** Description courte d'une promotion (listes, ticket). */
export function resumePromo(r: RegleP) {
  switch (r.type) {
    case "pct": return `−${String(r.valeur).replace(".", ",")} %`;
    case "montant": return `−${eur(r.valeur)} par article`;
    case "prix": return `Prix promo ${eur(r.valeur)}`;
    case "prixArticle": { const n = Object.keys(r.prixArticles ?? {}).length; return `Prix promo sur ${n} article${n > 1 ? "s" : ""}`; }
    case "xpoury": return `${r.acheter} achetés, ${r.payer} payés`;
    case "lot": return `${r.lotQte} pour ${eur(r.lotPrixCents ?? 0)}`;
    case "total": return `${r.totalMode === "montant" ? `−${eur(r.valeur)}` : `−${String(r.valeur).replace(".", ",")} %`} dès ${eur(r.seuilCents ?? 0)} d'achat`;
  }
}

/** État d'une promotion à une date (AAAA-MM-JJ). */
export function etatPromo(p: Pick<PromoDef, "actif" | "debut" | "fin">, jour: string): { k: "inactive" | "avenir" | "encours" | "terminee"; label: string; bg: string; fg: string } {
  if (!p.actif) return { k: "inactive", label: "Inactive", bg: "#f1f5f9", fg: "#64748b" };
  if (p.fin && p.fin < jour) return { k: "terminee", label: "Terminée", bg: "#fef2f2", fg: "#b91c1c" };
  if (p.debut && p.debut > jour) return { k: "avenir", label: "À venir", bg: "#eff6ff", fg: "#1d4ed8" };
  return { k: "encours", label: "En cours", bg: "#ecfdf5", fg: "#047857" };
}

// ---------- Contexte (heure du logiciel) ----------
export type Instant = { jour: string; dow: number; hm: string };
export function instantParis(d = new Date()): Instant {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: FUSEAU, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" }).formatToParts(d).map((p) => [p.type, p.value]));
  const dow = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(parts.weekday) + 1;
  return { jour: `${parts.year}-${parts.month}-${parts.day}`, dow, hm: `${parts.hour}:${parts.minute}` };
}

export type ContexteP = { instant: Instant; etablissement: string; depot?: string; client: { id: string; fidele: boolean } | null };

/** La promotion est-elle en vigueur (période, jours, heures, établissement, client) ? */
export function promoEnVigueur(p: PromoDef, ctx: ContexteP, opts: { ignorerHeure?: boolean; ignorerClient?: boolean; ignorerEtab?: boolean } = {}) {
  if (!p.actif) return false;
  const { jour, dow, hm } = ctx.instant;
  if (p.debut && jour < p.debut) return false;
  if (p.fin && jour > p.fin) return false;
  const r = p.regle;
  if (r.jours.length && !r.jours.includes(dow)) return false;
  if (!opts.ignorerHeure && r.heureDebut && r.heureFin) {
    const dans = r.heureDebut <= r.heureFin ? hm >= r.heureDebut && hm < r.heureFin : hm >= r.heureDebut || hm < r.heureFin;
    if (!dans) return false;
  }
  if (!opts.ignorerEtab && r.etablissements.length && !r.etablissements.includes(ctx.etablissement)) return false;
  // Dépôt inconnu (étiquettes d'un établissement) : seul l'établissement compte.
  if (!opts.ignorerEtab && r.depots.length && ctx.depot !== undefined && !r.depots.includes(ctx.depot)) return false;
  if (!opts.ignorerClient) {
    if (r.clients === "identifies" && !ctx.client) return false;
    if (r.clients === "fideles" && !ctx.client?.fidele) return false;
  }
  return true;
}

// ---------- Lignes ----------
export type AttrsP = { categoryId: string | null; famille: string; rayon: string; marque: string; fournisseur: string; collection: string };
export type LigneP = {
  key: string;
  productId: string; parentId: string | null;
  qty: number; prixCents: number; poids: boolean;
  /** Article qui accepte une remise sur sa ligne / sa part d'une remise sur le total. */
  remisableLigne: boolean; remisablePied: boolean;
  /** Remise manuelle de la ligne (centimes), appliquée après les promotions de ligne. */
  manuelCents: number;
  attrs: AttrsP;
};
export type PromoAppliquee = { id: string; n: number; nom: string; cents: number };
/** Par ligne : remise des promotions (cents, dont ligneCents pour les promotions de ligne), détail, et remise manuelle retenue. */
export type ResultatPromo = { lignes: Record<string, { cents: number; ligneCents: number; promos: PromoAppliquee[]; manuelCents: number }>; totalCents: number };

const norm = (s: string) => s.trim().toLowerCase();
export function cibleOk(r: RegleP, l: Pick<LigneP, "productId" | "parentId" | "attrs">) {
  if (r.cible === "tous") return true;
  if (r.cible === "articles") return r.valeurs.includes(l.productId) || (!!l.parentId && r.valeurs.includes(l.parentId));
  if (r.cible === "categorie") return !!l.attrs.categoryId && r.valeurs.includes(l.attrs.categoryId);
  const v = norm(l.attrs[r.cible] ?? "");
  return !!v && r.valeurs.some((x) => norm(x) === v);
}
/** Article concerné par une promotion de ligne : la cible, et un article qui accepte les remises (sauf s'il est choisi nommément). */
const concerne = (r: RegleP, l: LigneP) => cibleOk(r, l) && (r.cible === "articles" || (r.type === "total" ? l.remisablePied : l.remisableLigne));

/**
 * Remise de chaque ligne pour une promotion de ligne, calculée sur le prix restant de chaque ligne (`reste`, centimes TTC).
 * Les promotions par quantité (X pour Y, lot) regroupent les unités de toutes les lignes concernées (les moins chères offertes).
 */
function remisesDe(p: PromoDef, lignes: LigneP[], reste: Map<string, number>): Map<string, number> {
  const r = p.regle;
  const out = new Map<string, number>();
  const ls = lignes.filter((l) => concerne(r, l) && (reste.get(l.key) ?? 0) > 0);
  if (!ls.length) return out;
  if (r.type === "pct" || r.type === "montant" || r.type === "prix" || r.type === "prixArticle") {
    let qteRestante = r.quantiteMax ?? Infinity;
    for (const l of ls) {
      const q = l.poids ? l.qty : Math.min(l.qty, qteRestante);
      if (q <= 0) continue;
      const unit = (reste.get(l.key) ?? 0) / l.qty; // prix unitaire restant
      let d = 0;
      if (r.type === "pct") d = Math.round(unit * q * Math.min(100, Math.max(0, r.valeur)) / 100);
      else if (r.type === "montant") d = Math.round(Math.min(unit, Math.max(0, r.valeur)) * q);
      else {
        const cible = r.type === "prixArticle" ? r.prixArticles?.[l.productId] ?? (l.parentId ? r.prixArticles?.[l.parentId] : undefined) : r.valeur;
        if (cible === undefined) continue;
        d = Math.round(Math.max(0, unit - Math.max(0, cible)) * q);
      }
      if (!l.poids && Number.isFinite(qteRestante)) qteRestante -= q;
      if (d > 0) out.set(l.key, d);
    }
  } else if (r.type === "xpoury" || r.type === "lot") {
    // Unités concernées (articles à l'unité seulement), de la plus chère à la moins chère.
    const unites: { key: string; prix: number }[] = [];
    for (const l of ls) {
      if (l.poids) continue;
      const unit = (reste.get(l.key) ?? 0) / l.qty;
      for (let i = 0; i < Math.round(l.qty); i++) unites.push({ key: l.key, prix: unit });
    }
    unites.sort((a, b) => b.prix - a.prix);
    const taille = r.type === "xpoury" ? Math.max(1, r.acheter ?? 3) : Math.max(1, r.lotQte ?? 3);
    let groupes = Math.floor(unites.length / taille);
    if (r.quantiteMax) groupes = Math.min(groupes, Math.floor(r.quantiteMax / taille));
    for (let g = 0; g < groupes; g++) {
      const grp = unites.slice(g * taille, (g + 1) * taille);
      if (r.type === "xpoury") {
        // Les (X − Y) unités les moins chères du groupe sont offertes.
        const offertes = Math.max(0, taille - Math.min(taille, r.payer ?? 2));
        for (const u of grp.slice(taille - offertes)) out.set(u.key, (out.get(u.key) ?? 0) + Math.round(u.prix));
      } else {
        const somme = grp.reduce((a, u) => a + u.prix, 0);
        const remise = Math.max(0, somme - (r.lotPrixCents ?? 0));
        if (remise <= 0) continue;
        // Remise du lot répartie au prorata du prix des unités.
        let reparti = 0;
        grp.forEach((u, i) => {
          const part = i === grp.length - 1 ? remise - reparti : Math.round((remise * u.prix) / somme);
          reparti += part;
          out.set(u.key, (out.get(u.key) ?? 0) + part);
        });
      }
    }
  }
  // Plafond par ticket : remise ramenée au plafond, au prorata.
  const tot = [...out.values()].reduce((a, b) => a + b, 0);
  if (r.plafondCents && tot > r.plafondCents) {
    let reparti = 0;
    const cles = [...out.keys()];
    cles.forEach((k, i) => {
      const v = i === cles.length - 1 ? r.plafondCents! - reparti : Math.round((out.get(k)! * r.plafondCents!) / tot);
      reparti += v;
      out.set(k, v);
    });
  }
  for (const [k, v] of out) out.set(k, Math.max(0, Math.min(v, reste.get(k) ?? 0)));
  return out;
}

/**
 * Applique les promotions en vigueur à un ticket.
 * 1. Promotions de ligne : sans cumul, chaque article reçoit la plus avantageuse (choix glouton par avantage total) ;
 *    avec le cumul, les promotions « cumulables » s'ajoutent ensuite, par priorité, sur le prix restant.
 * 2. Remises manuelles de ligne (déjà saisies), puis promotions sur le total du ticket, réparties au prorata.
 */
export function appliquerPromos(promos: PromoDef[], lignes: LigneP[], ctx: ContexteP, reglages: ReglagesPromo): ResultatPromo {
  const brut = new Map(lignes.map((l) => [l.key, Math.round(l.prixCents * l.qty)]));
  const res: ResultatPromo = {
    lignes: Object.fromEntries(lignes.map((l) => [l.key, { cents: 0, ligneCents: 0, promos: [], manuelCents: Math.max(0, Math.min(l.manuelCents, brut.get(l.key) ?? 0)) }])),
    totalCents: 0,
  };
  if (!reglages.actif || !lignes.length) return res;
  const valides = promos.filter((p) => promoEnVigueur(p, ctx)).sort((a, b) => b.regle.priorite - a.regle.priorite || a.number - b.number);
  if (!valides.length) return res;
  const reste = new Map(brut);
  const ajouter = (p: PromoDef, m: Map<string, number>) => {
    for (const [k, c] of m) {
      if (c <= 0) continue;
      reste.set(k, (reste.get(k) ?? 0) - c);
      res.lignes[k].cents += c;
      res.lignes[k].promos.push({ id: p.id, n: p.number, nom: p.nom, cents: c });
    }
  };
  const cumulables = (p: PromoDef) => reglages.cumul && p.regle.cumulable;
  // 1. Promotions de ligne.
  const ligne = valides.filter((p) => p.regle.type !== "total");
  const exclusives = ligne.filter((p) => !cumulables(p));
  const prises = new Set<string>();
  let candidates = exclusives.map((p) => ({ p, m: remisesDe(p, lignes, reste) }));
  while (candidates.length) {
    // La promotion qui fait gagner le plus au client passe en premier ; ses articles ne prennent plus d'autre promotion exclusive.
    candidates.sort((a, b) => [...b.m.values()].reduce((x, y) => x + y, 0) - [...a.m.values()].reduce((x, y) => x + y, 0) || b.p.regle.priorite - a.p.regle.priorite);
    const best = candidates.shift()!;
    const libres = lignes.filter((l) => !prises.has(l.key));
    const m = remisesDe(best.p, libres, reste);
    if ([...m.values()].some((v) => v > 0)) { ajouter(best.p, m); for (const k of m.keys()) prises.add(k); }
    candidates = candidates.map((c) => ({ p: c.p, m: remisesDe(c.p, lignes.filter((l) => !prises.has(l.key)), reste) })).filter((c) => [...c.m.values()].some((v) => v > 0));
  }
  for (const p of ligne.filter(cumulables)) ajouter(p, remisesDe(p, lignes, reste));
  for (const l of lignes) res.lignes[l.key].ligneCents = res.lignes[l.key].cents;
  // 2. Remises manuelles (sur le prix restant), puis promotions sur le total.
  const apresManuel = new Map(lignes.map((l) => {
    const r = Math.max(0, reste.get(l.key) ?? 0);
    const m = Math.max(0, Math.min(l.manuelCents, r));
    res.lignes[l.key].manuelCents = m;
    return [l.key, r - m];
  }));
  const totaux = valides.filter((p) => p.regle.type === "total");
  const calcTotal = (p: PromoDef) => {
    const r = p.regle;
    const ls = lignes.filter((l) => concerne(r, l) && (cumulables(p) || !res.lignes[l.key].promos.length) && (apresManuel.get(l.key) ?? 0) > 0);
    const base = ls.reduce((a, l) => a + (apresManuel.get(l.key) ?? 0), 0);
    if (!ls.length || base <= 0 || base < (r.seuilCents ?? 0)) return null;
    let remise = r.totalMode === "montant" ? Math.round(r.valeur) : Math.round((base * Math.min(100, Math.max(0, r.valeur))) / 100);
    if (r.plafondCents) remise = Math.min(remise, r.plafondCents);
    remise = Math.max(0, Math.min(remise, base));
    if (!remise) return null;
    const m = new Map<string, number>();
    let reparti = 0;
    ls.forEach((l, i) => {
      const part = i === ls.length - 1 ? remise - reparti : Math.round((remise * (apresManuel.get(l.key) ?? 0)) / base);
      reparti += part;
      m.set(l.key, Math.min(part, apresManuel.get(l.key) ?? 0));
    });
    return m;
  };
  const appliquerTotal = (p: PromoDef, m: Map<string, number>) => {
    for (const [k, c] of m) apresManuel.set(k, (apresManuel.get(k) ?? 0) - c);
    ajouter(p, m);
  };
  // Une seule promotion « total » exclusive (la meilleure), puis les cumulables.
  const exclT = totaux.filter((p) => !cumulables(p)).map((p) => ({ p, m: calcTotal(p) })).filter((x): x is { p: PromoDef; m: Map<string, number> } => !!x.m)
    .sort((a, b) => [...b.m.values()].reduce((x, y) => x + y, 0) - [...a.m.values()].reduce((x, y) => x + y, 0));
  if (exclT[0]) appliquerTotal(exclT[0].p, exclT[0].m);
  for (const p of totaux.filter(cumulables)) { const m = calcTotal(p); if (m) appliquerTotal(p, m); }
  res.totalCents = Object.values(res.lignes).reduce((a, l) => a + l.cents, 0);
  return res;
}

/** Prix promotionnel affiché sur l'étiquette : la meilleure remise à l'unité en vigueur sans condition (ni quantité, ni total, ni client, ni heure). */
export function prixEtiquette(promos: PromoDef[], l: Pick<LigneP, "productId" | "parentId" | "attrs" | "prixCents" | "remisableLigne">, instant: Instant, lieu?: { etablissement: string; depot?: string }): number | null {
  let best = 0;
  for (const p of promos) {
    const r = p.regle;
    if (!["pct", "montant", "prix", "prixArticle"].includes(r.type) || r.clients !== "tous" || (r.heureDebut && r.heureFin)) continue;
    // Sans lieu (étiquettes pour tous les magasins), l'établissement et le dépôt ne comptent pas.
    if (!promoEnVigueur(p, { instant, etablissement: lieu?.etablissement ?? "", depot: lieu?.depot, client: null }, { ignorerEtab: !lieu })) continue;
    if (!cibleOk(r, l) || (r.cible !== "articles" && !l.remisableLigne)) continue;
    const pa = r.type === "prixArticle" ? r.prixArticles?.[l.productId] ?? (l.parentId ? r.prixArticles?.[l.parentId] : undefined) : undefined;
    if (r.type === "prixArticle" && pa === undefined) continue;
    const d = r.type === "pct" ? Math.round((l.prixCents * r.valeur) / 100) : r.type === "montant" ? Math.min(l.prixCents, r.valeur) : Math.max(0, l.prixCents - (pa ?? r.valeur));
    if (d > best) best = d;
  }
  return best > 0 ? l.prixCents - best : null;
}
