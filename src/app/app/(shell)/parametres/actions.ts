"use server";

import { lireAutres } from "@/lib/peripheriques-autres";

import { etablissementDeCaisse } from "@/lib/depots-caisse";
import { lireTouches } from "@/lib/touches";
import { PARTIES_CAISSE, dupliquerParties, estPartie, partieActuelle } from "@/lib/dupliquer-caisse";
import { etablissementsFor, prochainCodeDepot } from "@/lib/societe";

import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, asc, count, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { lireReglages } from "@/lib/reglages-caisse";
import { POSTE_COOKIE, caissesFor, optionsCaisse, newCaisse, DEFAULT_DENOMINATIONS, POS_BLOCKS, POS_FUNCTIONS, type PosBlockKey, type PosBouton, type PosFunctionKey, type PosLayout, type TenantSettings } from "@/lib/metiers";
import { cookieSecurise } from "@/lib/cookie-securise";

const PAGES: Record<string, string> = {
  etablissement: "Établissement", demarque: "Motifs de démarque", especes: "Pièces et billets", ticket: "Modèle de ticket",
  "ecran-vente": "Écran de vente", messages: "Messages du jour", postes: "Postes de travail", caisses: "Caisses", categories: "Catégories d'articles",
};
async function update(path: string, mutate: (s: TenantSettings) => void) {
  const { user, tenant } = await requireManager();
  const s = structuredClone(tenant.settings);
  mutate(s);
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  const page = path.match(/^\/app\/parametres\/([a-z-]+)/)?.[1] ?? "";
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Paramètres modifiés : ${PAGES[page] ?? "Paiements, TVA et modules"}` });
  revalidatePath("/app", "layout");
  redirect(`${path}${path.includes("?") ? "&" : "?"}ok=1`);
}

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const lines = (v: string) => [...new Set(v.split(/\r?\n/).map((x) => x.trim()).filter(Boolean))];

export async function saveEtablissement(f: FormData) {
  const { tenant } = await requireManager();
  const name = str(f, "name") || tenant.name;
  await db.update(schema.tenants).set({ name }).where(eq(schema.tenants.id, tenant.id));
  await update("/app/parametres/etablissement", (s) => {
    s.shop = {
      legalName: str(f, "legalName"), address: str(f, "address"), zip: str(f, "zip"), city: str(f, "city"),
      phone: str(f, "phone"), siret: str(f, "siret"), vatNumber: str(f, "vatNumber"),
    };
  });
}

// ---- Caisses ----
/** Garde l'ancienne liste de noms à jour (tickets, filtres) : caisses disponibles, par rang. */
function syncRegisters(s: TenantSettings) {
  const list = (s.caisses ?? []).filter((c) => !c.unavailable).sort((a, b) => a.rank - b.rank);
  s.registers = list.length ? list.map((c) => c.label) : ["Caisse 1"];
}
const on = (f: FormData, k: string) => f.get(k) === "on";
const cents = (v: string) => Math.max(0, Math.round(Number(v.replace(",", ".").replace(/\s/g, "")) * 100) || 0);

export async function createCaisse() {
  const { user, tenant } = await requireManager();
  const s = structuredClone(tenant.settings);
  const list = caissesFor(s);
  const next = Math.max(0, ...list.map((c) => Number(c.code) || 0)) + 1;
  const code = String(next).padStart(3, "0");
  list.push(newCaisse(code, list.length + 1, `Caisse ${next}`, user.name));
  s.caisses = list;
  syncRegisters(s);
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  revalidatePath("/app", "layout");
  redirect(`/app/parametres/caisses/fiche?code=${code}&new=1`);
}

export async function saveCaisseFiche(f: FormData) {
  const { user, tenant } = await requireManager();
  const code = str(f, "code");
  const tab = str(f, "onglet") || "generalites";
  const s = structuredClone(tenant.settings);
  const list = caissesFor(s);
  const c = list.find((x) => x.code === code);
  if (!c) redirect("/app/parametres/caisses");
  if (tab === "generalites") {
    c.rank = Math.max(1, Number(str(f, "rank")) || c.rank);
    c.label = str(f, "label").slice(0, 40) || c.label;
    c.unavailable = on(f, "unavailable");
    // Établissement, dépôts utilisables (les siens seulement) et dépôt par défaut ; dépôt propre créé à la demande (GYL 10 déc.).
    const { etablissements, depots } = etablissementsFor(s);
    const etab = etablissements.some((e) => e.code === str(f, "etablissement")) ? str(f, "etablissement") : etablissementDeCaisse(s, c);
    let siens = depots.filter((d) => d.etablissement === etab);
    let propre = siens.find((d) => d.caisse === c.code);
    if (on(f, "creerDepot") && !propre) {
      propre = { code: prochainCodeDepot(depots), name: `Caisse ${c.label}`.slice(0, 60), etablissement: etab, type: "Caisse", caisse: c.code };
      s.company ??= {};
      s.company.depots = [...depots, propre];
      siens = [...siens, propre];
    }
    const codes = new Set(siens.map((d) => d.code));
    const voulu = str(f, "depot") === "__nouveau" ? propre?.code ?? "" : str(f, "depot");
    c.etablissement = etab;
    c.depot = codes.has(voulu) ? voulu : siens[0]?.code ?? c.depot;
    c.depots = [...new Set([c.depot, ...f.getAll("depots").map(String).filter((x) => codes.has(x)), ...(propre && on(f, "creerDepot") ? [propre.code] : [])])];
    const z = str(f, "zeroPriceControl");
    c.sale = {
      defaultCustomerId: str(f, "defaultCustomerId"),
      customerEntry: on(f, "customerEntry"),
      customerByName: on(f, "customerByName"),
      attachLastTicket: on(f, "attachLastTicket"),
      customerThresholdCents: cents(str(f, "customerThreshold")),
      gridPreposition: on(f, "gridPreposition"),
      autoNewLine: on(f, "autoNewLine"),
      showBasePrice: on(f, "showBasePrice"),
      priceMode: str(f, "priceMode") === "ht" ? "ht" : "ttc",
      zeroPriceControl: z === "aucun" || z === "bloquer" ? z : "avertir",
      invoiceOverThreshold: on(f, "invoiceOverThreshold"),
      invoiceIfCompany: on(f, "invoiceIfCompany"),
      emptyLinesAllowed: on(f, "emptyLinesAllowed"),
      pauseBeforeNext: on(f, "pauseBeforeNext"),
      validateChequePrint: on(f, "validateChequePrint"),
      forceUppercase: on(f, "forceUppercase"),
    };
  } else if (tab === "preferences" || tab === "ticket") {
    const drawer = str(f, "drawer");
    const pf = tab === "preferences";
    c.prefs = {
      ...c.prefs,
      autoPrint: pf ? on(f, "autoPrint") : c.prefs.autoPrint,
      confirmEmpty: pf ? on(f, "confirmEmpty") : c.prefs.confirmEmpty,
      defaultService: !pf ? c.prefs.defaultService : ["Sur place", "À emporter", "Livraison"].includes(str(f, "defaultService")) ? str(f, "defaultService") : c.prefs.defaultService || "Sur place",
      printEnabled: pf ? on(f, "printEnabled") : c.prefs.printEnabled,
      apercu: !pf ? c.prefs.apercu : str(f, "apercu") === "auto" ? "auto" : "demande",
      copies: !f.has("copies") ? c.prefs.copies : Math.max(1, Math.min(5, Number(str(f, "copies")) || 1)),
      printAddition: f.has("resto") ? on(f, "printAddition") : c.prefs.printAddition,
      printKitchen: f.has("resto") ? on(f, "printKitchen") : c.prefs.printKitchen,
      drawer: !pf ? c.prefs.drawer : drawer === "toujours" || drawer === "jamais" ? drawer : "especes",
      ownTicket: f.has("t_present") ? on(f, "ownTicket") : c.prefs.ownTicket,
      vendeur: f.has("vend_present") ? {
        entete: on(f, "vend_entete"),
        reprise: str(f, "vend_reprise") === "dernier" ? "dernier" : "aucune",
        ligne: on(f, "vend_ligne"),
        repriseLigne1: str(f, "vend_l1") === "entete" ? "entete" : "caisse",
        repriseSuivant: str(f, "vend_suiv") === "precedente" ? "precedente" : "entete",
        obligatoire: on(f, "vend_obligatoire"),
        parDefaut: /^[0-9a-f-]{36}$/.test(str(f, "vend_defaut")) ? str(f, "vend_defaut") : "",
      } : c.prefs.vendeur,
      paiement: f.has("pai_present") ? {
        rendu: s.paymentMethods.includes(str(f, "pai_rendu")) ? str(f, "pai_rendu") : "especes",
        ecartChange: s.paymentMethods.includes(str(f, "pai_ecart")) ? str(f, "pai_ecart") : "",
        retour: "avoir",
        liaison: on(f, "pai_liaison"),
      } : c.prefs.paiement,
      ticket: !f.has("t_present") ? c.prefs.ticket : {
        header: str(f, "t_header").slice(0, 60),
        footer: str(f, "t_footer").slice(0, 300),
        ...(str(f, "t_mise") ? { mise: str(f, "t_mise").slice(0, 40) } : {}),
        showLogo: on(f, "t_showLogo"),
        showSeller: on(f, "t_showSeller"),
        showCustomer: on(f, "t_showCustomer"),
        showVatDetail: on(f, "t_showVatDetail"),
        showHash: on(f, "t_showHash"),
      },
    };
    if (f.has("pai_present")) {
      const o = optionsCaisse(c);
      const liste = f.getAll("paiements").map(String).filter((m) => s.paymentMethods.includes(m));
      // Aucun mode coché : on garde le réglage précédent (une liste vide veut dire « tous les modes »).
      if (liste.length) o.complements = { ...o.complements, paiements: liste.length === s.paymentMethods.length ? [] : liste };
      c.options = o;
    }
  } else if (tab === "peripheriques") {
    const pick = <T extends string>(v: string, ok: readonly T[], d: T): T => (ok.includes(v as T) ? (v as T) : d);
    const n = (k: string, min: number, max: number, d: number) => Math.max(min, Math.min(max, Number(str(f, k)) || d));
    c.peripheriques = {
      imprimante: {
        connexion: pick(str(f, "imp_connexion"), ["systeme", "usb", "serie", "reseau", "service"] as const, "systeme"),
        nom: str(f, "imp_nom").slice(0, 60),
        adresse: str(f, "imp_adresse").slice(0, 120),
        largeur: str(f, "imp_largeur") === "58" ? 58 : 80,
        charset: pick(str(f, "imp_charset"), ["pc858", "pc850", "wpc1252"] as const, "pc858"),
        coupe: on(f, "imp_coupe"),
        vitesse: n("imp_vitesse", 1200, 115200, 9600),
        modele: str(f, "imp_modele").slice(0, 80),
      },
      tiroir: {
        branchement: pick(str(f, "tir_branchement"), ["imprimante", "independant", "aucun"] as const, "imprimante"),
        broche: str(f, "tir_broche") === "1" ? 1 : 0,
        impulsion: n("tir_impulsion", 20, 500, 100),
      },
      lecteur: { mode: pick(str(f, "lec_mode"), ["clavier", "camera", "serie"] as const, "clavier"), suffixe: pick(str(f, "lec_suffixe"), ["entree", "tab", "aucun"] as const, "entree") },
      afficheur: { type: pick(str(f, "aff_type"), ["aucun", "ecran", "serie"] as const, "aucun"), message: str(f, "aff_message").slice(0, 40), modele: str(f, "aff_modele").slice(0, 80) },
      tpe: { type: pick(str(f, "tpe_type"), ["aucun", "autonome", "connecte"] as const, "autonome"), connexion: pick(str(f, "tpe_connexion"), ["", "usb", "serie", "reseau"] as const, ""), adresse: str(f, "tpe_adresse").slice(0, 120) },
      balance: { type: pick(str(f, "bal_type"), ["aucun", "serie", "usb"] as const, "aucun"), protocole: str(f, "bal_protocole").slice(0, 40), modele: str(f, "bal_modele").slice(0, 80) },
      borne: { type: pick(str(f, "bor_type"), ["aucune", "ecran", "reseau"] as const, "aucune"), nom: str(f, "bor_nom").slice(0, 40), adresse: str(f, "bor_adresse").slice(0, 120), message: str(f, "bor_message").slice(0, 60) || "Scannez un article", delai: n("bor_delai", 2, 60, 8) },
      autres: lireAutres(f),
    };
  } else if (["gestion", "journee"].includes(tab)) {
    const pct = (k: string) => Math.max(0, Math.min(100, Number(str(f, k).replace(",", ".")) || 0));
    const o = optionsCaisse(c);
    if (tab === "gestion") {
      o.complements = { paiements: o.complements.paiements, afficherStock: on(f, "afficherStock") };
      const sn = str(f, "stockNegatif");
      o.gestion = { stockNegatif: sn === "avertir" || sn === "bloquer" ? sn : "autoriser", verrouillageMin: Math.max(0, Math.min(240, Math.round(Number(str(f, "verrouillageMin")) || 0))), parametrageCaisse: on(f, "parametrageCaisse") };
    }
    if (tab === "gestion") o.retours = { mode: str(f, "retourMode") === "libre" ? "libre" : "controle", delaiJours: Math.max(0, Math.min(3650, Math.round(Number(str(f, "delaiJours")) || 0))) };
    if (tab === "gestion") o.remise = { ligneMaxPct: pct("ligneMaxPct"), ticketMaxPct: pct("ticketMaxPct"), offrir: on(f, "offrir") };
    if (tab === "journee") o.journees = { ouverture: str(f, "ouverture") === "automatique" ? "automatique" : "manuelle", heureFermeture: /^\d{2}:\d{2}$/.test(str(f, "heureFermeture")) ? str(f, "heureFermeture") : "" };
    if (tab === "journee") o.fin = { comptageObligatoire: on(f, "comptageObligatoire"), ecartTolereCents: cents(str(f, "ecartTolere")), zAuto: on(f, "zAuto") };
    // Si toutes les caisses sont listées comme acceptant tout, on garde une liste vide (= tous les modes).
    if (o.complements.paiements.length === s.paymentMethods.length) o.complements.paiements = [];
    c.options = o;
    if (tab === "journee") c.fund = { amountCents: cents(str(f, "fundAmount")), countAtOpening: on(f, "countAtOpening"), keepAtClosure: on(f, "keepAtClosure") };
  }
  { const rg = lireReglages(tab, f, c.prefs.reglages); if (rg) c.prefs = { ...c.prefs, reglages: rg }; }
  if (list.every((x) => x.unavailable)) c.unavailable = false; // il faut au moins une caisse disponible
  c.updatedAt = new Date().toISOString();
  c.updatedBy = user.name;
  s.caisses = list;
  syncRegisters(s);
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Fiche caisse ${code} modifiée (${tab})` });
  revalidatePath("/app", "layout");
  redirect(`/app/parametres/caisses/fiche?code=${code}&onglet=${tab}&ok=1`);
}

export async function saveDemarque(f: FormData) {
  await update("/app/parametres/demarque", (s) => {
    s.markdownReasons = lines(str(f, "reasons"));
    if (f.has("entrees")) s.entryReasons = lines(str(f, "entrees"));
  });
}

export async function saveEspeces(f: FormData) {
  await update("/app/parametres/especes", (s) => {
    s.cashDenominations = DEFAULT_DENOMINATIONS.filter((d) => f.get(`d_${d}`) === "on");
  });
}

export async function saveTicket(f: FormData) {
  await update("/app/parametres/ticket", (s) => {
    s.ticketHeader = str(f, "ticketHeader");
    s.ticketFooter = str(f, "ticketFooter");
    s.ticketOptions = {
      showVatDetail: f.get("showVatDetail") === "on",
      showSeller: f.get("showSeller") === "on",
      showHash: f.get("showHash") === "on",
      showCustomer: f.get("showCustomer") === "on",
      showLogo: f.get("showLogo") === "on",
    };
  });
}

/** Mises en page du ticket de l'entreprise et mise en page par défaut (GYL 10 déc.). */
export async function saveTicketMises(f: FormData) {
  const { lireMise } = await import("@/lib/tickets-modeles");
  let liste: unknown[] = [];
  try { liste = JSON.parse(str(f, "mises") || "[]"); } catch { liste = []; }
  await update(`/app/parametres/ticket${str(f, "ouvrir") ? `?mise=${encodeURIComponent(str(f, "ouvrir"))}` : ""}`, (s) => {
    s.company ??= {};
    s.company.ticketMises = (Array.isArray(liste) ? liste : []).map(lireMise).filter((m) => m && !m.fourni).slice(0, 30);
    const def = str(f, "defaut");
    if (def) s.company.ticketMise = def;
  });
}

/** Écran de caisse, réglé dans la fiche de la caisse (GYL 10 déc.) : disposition propre à la caisse ou commune. */
const ecranRetour = (code: string) => `/app/parametres/caisses/fiche?code=${encodeURIComponent(code)}&onglet=ecran`;
export async function saveEcranCaisse(f: FormData) {
  const code = str(f, "caisse");
  const propre = str(f, "portee") === "propre";
  await update(ecranRetour(code), (s) => {
    const color = (v: unknown) => (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v : "#0e3a5f");
    let brut: unknown[] = [];
    try { brut = JSON.parse(str(f, "boutons") || "[]"); } catch { brut = []; }
    const boutons: PosBouton[] = (Array.isArray(brut) ? brut : []).slice(0, 40).flatMap((x): PosBouton[] => {
      const o = (x ?? {}) as Record<string, unknown>;
      const type = o.type === "article" || o.type === "vide" ? o.type : "fonction";
      const label = String(o.label ?? "").trim().slice(0, 30);
      const lg = Math.round(Number(o.largeur));
      const base = { label, color: color(o.color), actif: o.actif !== false, ...(lg >= 2 && lg <= 8 ? { largeur: lg } : {}) };
      if (type === "vide") return [{ type, ...base, label: "" }];
      if (type === "article") return []; // les articles se placent dans les touches d'articles (GYL 10 déc.)
      const key = String(o.key ?? "") as PosFunctionKey;
      return key in POS_FUNCTIONS ? [{ type, key, ...base, label: label || POS_FUNCTIONS[key] }] : [];
    });
    const vus = new Set<PosFunctionKey>();
    const functions = boutons.flatMap((b) => (b.type === "fonction" && b.key && !vus.has(b.key) ? (vus.add(b.key), [{ key: b.key, label: b.label, color: b.color, visible: b.actif }]) : []));
    for (const key of Object.keys(POS_FUNCTIONS) as PosFunctionKey[]) if (!vus.has(key)) functions.push({ key, label: POS_FUNCTIONS[key], color: "#0e3a5f", visible: false });
    const size = str(f, "tileSize");
    const columns = Number(str(f, "columns"));
    const cb = Number(str(f, "colonnesBoutons"));
    let touches: unknown = {};
    try { touches = JSON.parse(str(f, "touches") || "{}"); } catch { touches = {}; }
    let pr: unknown = [];
    try { pr = JSON.parse(str(f, "paiementsRapides") || "[]"); } catch { pr = []; }
    const paiementsRapides = [...new Set((Array.isArray(pr) ? pr : []).map(String).filter((m) => s.paymentMethods.includes(m)))].slice(0, 12);
    const layout: PosLayout = {
      functions,
      boutons,
      ...(paiementsRapides.length ? { paiementsRapides } : {}),
      ...(Number(str(f, "lignesTicket")) >= 1 && Number(str(f, "lignesTicket")) <= 30 ? { lignesTicket: Math.round(Number(str(f, "lignesTicket"))) } : {}),
      ...(Number(str(f, "lignesTouches")) >= 1 && Number(str(f, "lignesTouches")) <= 20 ? { lignesTouches: Math.round(Number(str(f, "lignesTouches"))) } : {}),
      ...(Number(str(f, "largeurTicket")) >= 300 && Number(str(f, "largeurTicket")) <= 900 ? { largeurTicket: Math.round(Number(str(f, "largeurTicket"))) } : {}),
      touches: lireTouches(touches),
      colonnesBoutons: cb >= 2 && cb <= 8 ? cb : 3,
      tileSize: size === "xs" || size === "s" || size === "l" ? size : "m",
      columns: [3, 4, 5, 6, 7, 8].includes(columns) ? columns : 0,
      showThumb: f.get("showThumb") === "on",
      blocks: Object.fromEntries((Object.keys(POS_BLOCKS) as PosBlockKey[]).map((k) => [k, f.get(`block_${k}`) === "on"])) as Record<PosBlockKey, boolean>,
    };
    const list = caissesFor(s);
    const c = list.find((x) => x.code === code);
    if (c) {
      if (propre) { c.layout = layout; c.prefs.ownLayout = true; }
      else { c.prefs.ownLayout = false; s.posLayout = layout; }
    }
    s.caisses = list;
  });
}

/** Range un article dans une catégorie de la caisse (création automatique de sa touche, GYL 10 déc.). */
export async function affecterCategorie(productId: string, categoryId: string): Promise<{ ok: boolean }> {
  const { tenant } = await requireManager();
  const cat = await db.query.categories.findFirst({ where: and(eq(schema.categories.id, categoryId), eq(schema.categories.tenantId, tenant.id)) });
  if (!cat) return { ok: false };
  await db.update(schema.products).set({ categoryId }).where(and(eq(schema.products.id, productId), eq(schema.products.tenantId, tenant.id)));
  revalidatePath("/app", "layout");
  return { ok: true };
}

/** Revient à la disposition commune (caisse) ou à celle par défaut du métier (disposition commune). */
export async function resetEcranCaisse(f: FormData) {
  const code = str(f, "caisse");
  await update(ecranRetour(code), (s) => {
    const list = caissesFor(s);
    const c = list.find((x) => x.code === code);
    if (c?.prefs.ownLayout) { delete c.layout; c.prefs.ownLayout = false; }
    else delete s.posLayout;
    s.caisses = list;
  });
}

export async function saveMessages(f: FormData) {
  await update("/app/parametres/messages", (s) => {
    s.dailyMessage = { text: str(f, "text").slice(0, 300), active: on(f, "active") };
  });
}

// ---- Postes de travail ----
async function savePostes(mutate: (s: TenantSettings, by: string) => void, suffix = "") {
  const { user, tenant } = await requireManager();
  const s = structuredClone(tenant.settings);
  mutate(s, user.name);
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  revalidatePath("/app", "layout");
  redirect(`/app/parametres/postes?ok=1${suffix}`);
}

/** Déclare l'appareil utilisé comme poste de travail et lui affecte une caisse. */
export async function declarePoste(f: FormData) {
  const id = randomUUID();
  const jar = await cookies();
  await savePostes((s, by) => {
    const now = new Date().toISOString();
    const caisses = caissesFor(s);
    const code = caisses.some((c) => c.code === str(f, "caisseCode")) ? str(f, "caisseCode") : caisses[0].code;
    s.postes = [...(s.postes ?? []), { id, name: str(f, "name").slice(0, 40) || "Poste", caisseCode: code, createdAt: now, createdBy: by, updatedAt: now, updatedBy: by }];
    jar.set(POSTE_COOKIE, id, { httpOnly: true, sameSite: "lax", secure: cookieSecurise(), path: "/", maxAge: 60 * 60 * 24 * 365 * 5 });
  });
}

export async function updatePoste(f: FormData) {
  await savePostes((s, by) => {
    const p = s.postes?.find((x) => x.id === str(f, "id"));
    if (!p) return;
    const caisses = caissesFor(s);
    if (caisses.some((c) => c.code === str(f, "caisseCode"))) p.caisseCode = str(f, "caisseCode");
    p.name = str(f, "name").slice(0, 40) || p.name;
    p.updatedAt = new Date().toISOString();
    p.updatedBy = by;
  });
}

export async function removePoste(f: FormData) {
  const id = str(f, "id");
  const jar = await cookies();
  await savePostes((s) => {
    s.postes = (s.postes ?? []).filter((x) => x.id !== id);
    if (jar.get(POSTE_COOKIE)?.value === id) jar.delete(POSTE_COOKIE);
  });
}

// ---- Catégories d'articles (créées et modifiées uniquement ici) ----
const HEX = /^#[0-9a-fA-F]{6}$/;
async function backToCategories(msg = "ok=1") {
  revalidatePath("/app", "layout");
  redirect(`/app/parametres/categories?${msg}`);
}

export async function createCategorie(f: FormData) {
  const { tenant } = await requireManager();
  const name = str(f, "name").slice(0, 40);
  if (!name) return backToCategories("err=nom");
  const existing = await db.query.categories.findMany({ where: eq(schema.categories.tenantId, tenant.id) });
  await db.insert(schema.categories).values({
    tenantId: tenant.id,
    name,
    color: HEX.test(str(f, "color")) ? str(f, "color") : "#64748b",
    position: Math.max(0, ...existing.map((c) => c.position)) + 1,
  });
  return backToCategories();
}

export async function updateCategorie(f: FormData) {
  const { tenant } = await requireManager();
  const name = str(f, "name").slice(0, 40);
  await db
    .update(schema.categories)
    .set({ ...(name ? { name } : {}), ...(HEX.test(str(f, "color")) ? { color: str(f, "color") } : {}), active: on(f, "active") })
    .where(and(eq(schema.categories.id, str(f, "id")), eq(schema.categories.tenantId, tenant.id)));
  return backToCategories();
}

/** Monte ou descend une catégorie d'un cran (ordre des onglets de l'écran de vente). */
export async function moveCategorie(f: FormData) {
  const { tenant } = await requireManager();
  const list = await db.query.categories.findMany({ where: eq(schema.categories.tenantId, tenant.id), orderBy: asc(schema.categories.position) });
  const i = list.findIndex((c) => c.id === str(f, "id"));
  const j = i + (str(f, "dir") === "up" ? -1 : 1);
  if (i >= 0 && j >= 0 && j < list.length) {
    [list[i], list[j]] = [list[j], list[i]];
    for (const [k, c] of list.entries()) {
      await db.update(schema.categories).set({ position: k + 1 }).where(and(eq(schema.categories.id, c.id), eq(schema.categories.tenantId, tenant.id)));
    }
  }
  return backToCategories();
}

export async function deleteCategorie(f: FormData) {
  const { tenant } = await requireManager();
  const id = str(f, "id");
  const [{ n }] = await db
    .select({ n: count() })
    .from(schema.products)
    .where(and(eq(schema.products.tenantId, tenant.id), eq(schema.products.categoryId, id)));
  if (n > 0) return backToCategories("err=utilisee");
  await db.delete(schema.categories).where(and(eq(schema.categories.id, id), eq(schema.categories.tenantId, tenant.id)));
  return backToCategories();
}

// ---- Logo en fond d'écran de caisse ----
function imageMime(b: Buffer): string | null {
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length > 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return null;
}
/** Retour après le logo : l'onglet « Écran de caisse » d'une caisse. */
const logoRetour = (f: FormData) => { const r = str(f, "retour"); return r.startsWith("/app/parametres/caisses/fiche?") ? r : "/app/parametres/caisses"; };
export async function saveLogo(f: FormData) {
  const { tenant } = await requireManager();
  const retour = logoRetour(f);
  const sep = retour.includes("?") ? "&" : "?";
  const file = f.get("logo");
  let newVersion = 0;
  if (file instanceof File && file.size > 0) {
    if (file.size > 500_000) redirect(`${retour}${sep}logo=taille`);
    const buf = Buffer.from(await file.arrayBuffer());
    const mime = imageMime(buf);
    if (!mime) redirect(`${retour}${sep}logo=format`);
    await db
      .insert(schema.assets)
      .values({ tenantId: tenant.id, kind: "logo", mime, data: buf })
      .onConflictDoUpdate({ target: [schema.assets.tenantId, schema.assets.kind], set: { mime, data: buf, updatedAt: new Date() } });
    newVersion = Date.now();
  }
  const has = newVersion || tenant.settings.posLogo;
  if (!has) redirect(`${retour}${sep}logo=fichier`);
  const pick = <T extends string>(v: string, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);
  await update(retour, (s) => {
    s.posLogo = {
      version: newVersion || s.posLogo!.version,
      opacity: Math.min(60, Math.max(5, Number(str(f, "opacity")) || 12)),
      size: pick(str(f, "size"), ["s", "m", "l"] as const, "m"),
      position: pick(str(f, "position"), ["center", "top", "bottom"] as const, "center"),
      where: pick(str(f, "where"), ["ticket", "articles", "both"] as const, "both"),
    };
  });
}
export async function removeLogo(f: FormData) {
  const { tenant } = await requireManager();
  await db.delete(schema.assets).where(and(eq(schema.assets.tenantId, tenant.id), eq(schema.assets.kind, "logo")));
  await update(logoRetour(f), (s) => {
    delete s.posLogo;
  });
}

/** Duplique le paramétrage d'une caisse (parties choisies) sur d'autres caisses (GYL 11 déc.). */
export async function dupliquerCaisse(f: FormData) {
  const { user, tenant } = await requireManager();
  const s = structuredClone(tenant.settings);
  const list = caissesFor(s);
  const src = list.find((x) => x.code === str(f, "source"));
  const parties = [...new Set(f.getAll("parties").map(String).filter(estPartie).map(partieActuelle))];
  const cibles = list.filter((x) => src && x.code !== src.code && f.getAll("cibles").map(String).includes(x.code));
  const retour = `/app/parametres/caisses/dupliquer?source=${encodeURIComponent(str(f, "source"))}`;
  if (!src || !parties.length || !cibles.length || !on(f, "confirme")) redirect(`${retour}&err=1`);
  const now = new Date().toISOString();
  for (const c of cibles) {
    dupliquerParties(src, c, parties);
    c.updatedAt = now;
    c.updatedBy = user.name;
  }
  s.caisses = list;
  syncRegisters(s);
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  const noms = PARTIES_CAISSE.filter((p) => parties.includes(p.k)).map((p) => p.label).join(", ");
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Paramétrage de la caisse ${src.code} dupliqué sur ${cibles.map((c) => c.code).join(", ")} (${noms})` });
  revalidatePath("/app", "layout");
  redirect(`${retour}&ok=${cibles.length}`);
}

/** Ajoute un modèle de périphérique personnel (GYL 11 déc.) ; renvoie la liste des modèles personnels. */
export async function ajouterModelePeripherique(m: { type: string; marque: string; modele: string; protocole: string; connexions: string; pilote: string }) {
  const { tenant } = await requireManager();
  const { TYPES_MODELES, lienSur, modelesPerso } = await import("@/lib/catalogue-peripheriques");
  if (!(m.type in TYPES_MODELES) || !m.modele.trim()) return { ok: false as const, error: "Indique au moins le modèle." };
  const s = structuredClone(tenant.settings);
  s.company ??= {};
  const l = modelesPerso(s.company);
  const t = (v: string, n: number) => String(v ?? "").trim().slice(0, n);
  l.push({ id: `perso-${randomUUID().slice(0, 8)}`, type: m.type as never, marque: t(m.marque, 40), modele: t(m.modele, 60), protocole: t(m.protocole, 60), connexions: t(m.connexions, 60), pilote: lienSur(t(m.pilote, 300)), perso: true });
  s.company.modelesPeripheriques = l.slice(-200);
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  return { ok: true as const, perso: s.company.modelesPeripheriques as import("@/lib/catalogue-peripheriques").ModelePeripherique[] };
}
