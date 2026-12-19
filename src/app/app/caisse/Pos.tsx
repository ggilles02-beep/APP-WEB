"use client";

import { envoyer as envoyerEscpos, liaisonDirecte, ticketBytes } from "@/lib/escpos";
import { arrondiSur, libelleArrondi, pasCaisse } from "@/lib/arrondi";
import { libelleNb, type GroupeOptions } from "@/lib/groupes-options";
import { dateFr } from "@/lib/dates";
import { ecrirePreference, lirePreference } from "@/app/app/preferences-actions";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { createSale, creerDevisCaisse, verifierAccordRemise } from "./actions";
import { annulerReservation, creerReservation, listerReservations, type ResaVue } from "./resa-client-actions";
import { exigence, paliers } from "@/lib/accord-remise";
import { donneesTicketLocal, enregistrerHorsLigne, envoyerFile, lignesTicketLocal, lireGabarit, rafraichirEtat, rafraichirGabarit, refLocale, toutesLesFiles } from "@/lib/hors-ligne-client";
import type { TicketLocal } from "@/components/TicketPreview";
import { enregistrerOperationCaisse, ouvrirJourneeAuto, quitterPoste, signalerPoste } from "./connexion-actions";
import { saveTableTicket } from "./salle-actions";
import { SeparerAddition } from "./SeparerAddition";
import { useRouter } from "next/navigation";
import { FicheWindow } from "@/components/FicheWindow";
import { ArticleSearch } from "@/components/ArticleSearch";
import type { ArticleRow, SearchConf } from "@/lib/recherche";
import { euros, parseEuros } from "@/lib/money";
import { reglage } from "@/lib/reglages-caisse";
import { TicketPreview } from "@/components/TicketPreview";
import { imprimerTicket, ouvrirTiroir, tiroirAOuvrir } from "@/components/impression";
import { ouvertureTiroir } from "../ticket/actions";
import { touchesDe } from "@/lib/touches";
import FlashStock from "./FlashStock";
import { libellePaiement, modesOperation, operationsCaisse } from "@/lib/modes-paiement";
import { appliquerPromos, instantParis, REGLAGES_PROMO_DEFAUT, type AttrsP, type PromoDef, type ReglagesPromo } from "@/lib/promotions";
import { PAYMENT_LABELS, type CaisseOptions, type Peripheriques, type CaissePrefs, type CaisseSale, type PosFunctionKey, type PosLayout, type TenantSettings } from "@/lib/metiers";
import { Users,
  Banknote, BarChart3, Ban, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, ClipboardList, CreditCard, Delete, Gift,
  Armchair, CalendarClock, LayoutGrid, Lock, Minus, NotebookPen, Pause, Percent, Play, Plus, Power, Printer, Receipt, RotateCcw, Search,
  ShoppingCart, Trash2, UserRound, Wallet, X, Eye, Inbox, Hash, Clock, Settings,
  UserPlus, Layers, Bookmark,
  ChefHat,
} from "lucide-react";
import { FUNC_ICONS } from "./func-icons";
import { usePaveReplie } from "@/components/usePaveReplie";
import { MENTION_VERSION } from "@/lib/version";
import { CommandesFenetre } from "@/components/CommandesFenetre";
type Product = {
  id: string;
  name: string;
  type: string;
  priceCents: number;
  vat?: number;
  categoryId: string | null;
  stock: number | null;
  sku: string | null;
  keywords?: string;
  barcode: string | null;
  codes?: string[];
  parentId?: string | null;
  values?: string[];
  hasVariants?: boolean;
  serie?: boolean;
  /** Promotions : rayon, famille… et remises acceptées (ligne, total). */
  attrs?: AttrsP;
  rl?: boolean;
  rp?: boolean;
  groupes?: GroupeOptions[];
  poste?: string;
};
type Cust = { id: string; name: string; phone: string | null; code?: string | null; email?: string | null; card?: string | null; first?: string; last?: string; city?: string; mobile?: string; adresse?: string; fidele?: boolean };
type LigneInit = { productId: string; quantity: number; discountCents: number; note?: string; opts?: string; supp?: number; env?: number; tenv?: number[]; tl?: number; tg?: Record<string, number>; orig?: string; fixed?: number };
type Line = { key: number; product: Product; quantity: number; discountCents: number; note?: string; opts?: string; supp?: number; maj?: number; env?: number; serie?: string; vendeur?: string; tenv?: number[]; tl?: number; tg?: Record<string, number>; orig?: string; /** Part d'une addition séparée : montant TTC exact de la ligne. */ fixed?: number };
type Payment = { method: string; amountCents: number; bon?: string };
type Parked = { id?: string; at: string; lines: Line[]; globalDiscount: number; customerId: string; extra: Record<string, string>; jour?: string; caisse?: string };


const FUNC_LINKS: Partial<Record<PosFunctionKey, string>> = {
  reglements: "/app/encaissements", cloture: "/app/journee/fermeture", journal: "/app/ventes", tableau: "/app/tableau-de-bord",
  annuler: "/app/ventes/modifier?action=annulation",
};

export default function Pos(props: {
  shopName: string;
  metier: string;
  caisses: { code: string; label: string; sale: CaisseSale; prefs: CaissePrefs; layout: PosLayout; per: Peripheriques; opt: CaisseOptions; etablissement?: string; depot?: string }[];
  /** Administrateur : peut ouvrir la fiche de la caisse depuis l'écran de vente. */
  canSetup?: boolean;
  /** Promotions actives et leur paramétrage (le serveur refait le calcul à l'enregistrement). */
  promos?: PromoDef[];
  reglagesPromo?: ReglagesPromo;
  /** Droit d'ouvrir le tiroir sans vente. */
  canDrawer?: boolean;
  canFlash?: boolean;
  /** Droit « changerVendeur » : le nom du vendeur en haut de l'écran ouvre la liste des vendeurs. */
  peutChangerVendeur?: boolean;
  /** Droit « factureTicket » : choix du modèle Facture A4 dans l'aperçu du ticket. */
  peutFacture?: boolean;
  /** Droit « devisCaisse » : devis A4 depuis le bouton Devis / note. */
  peutDevis?: boolean;
  /** Droit « reservationCaisse » : réservation client avec arrhes. */
  peutReserver?: boolean;
  /** Devis transformé en vente : ses lignes et son client remplissent le ticket ; il passe à « Transformé en vente » à l'encaissement. */
  devisInit?: { id: string; number: number; facturer?: boolean; ref?: string; customerId: string | null; ecarts?: string[]; lines: { productId: string; quantity: number; discountCents: number }[] } | null;
  /** Réservation ouverte pour retrait : ses lignes remplissent le ticket, ses arrhes se déduisent du règlement. */
  resaInit?: { id: string; number: number; customerId: string | null; arrhesCents: number; lines: { productId: string; quantity: number; discountCents: number }[] } | null;
  message: string;
  poste: { name: string; caisseCode: string | null } | null;
  /** Codes des caisses dont la journée est ouverte (pas de vente sinon). */
  openCaisses: string[];
  logo?: Logo | null;
  canChooseCaisse: boolean;
  /** Remise maximale autorisée (%), 0 = aucune remise (droits du vendeur). */
  maxDiscountPct?: number;
  cashier: string;
  /** Utilisateur connecté et vendeurs possibles (réglage de caisse « Gestion des vendeurs / caissiers »). */
  meId: string;
  vendeurs: { id: string; name: string }[];
  settings: TenantSettings;
  categories: { id: string; name: string; color: string }[];
  products: Product[];
  customers: Cust[];
  searchRows: ArticleRow[];
  searchConf: SearchConf;
  staff: string[];
  /** Ticket en cours d'une table ouverte depuis le plan de salle. */
  /** Encaissement d'une part d'addition séparée (lignes de la part, montants imposés). */
  partInit?: { k: number; n: number; amountCents: number } | null;
  tableInit?: { code: string; covers: number | null; lines: LigneInit[]; discountCents: number; customerId: string | null; extra: Record<string, string> } | null;
  /** Rendez-vous du planning à encaisser. */
  rdvInit?: { id: string; productId: string | null; customerId: string | null; prestataire: string; label: string } | null;
  /** Aperçu en taille réelle depuis le paramétrage (GYL 11 déc.) : code de la caisse, réglages non enregistrés lus dans sessionStorage, rien n'est enregistré. */
  apercu?: string;
  /** Commandes de fenêtre (installation locale, GYL 11 déc.). */
  fenetre?: { arret: boolean } | null;
}) {
  const { settings } = props;
  const isResto = !!settings.modules.tables;
  const [register, setRegister] = useState(props.apercu ?? props.poste?.caisseCode ?? props.caisses[0]?.code ?? "");
  const [apercuLayout, setApercuLayout] = useState<Partial<PosLayout> | null>(null);
  useEffect(() => {
    if (!props.apercu) return;
    try { setApercuLayout(JSON.parse(window.sessionStorage.getItem(`apercu-ecran:${props.apercu}`) ?? "null")); } catch { /* réglages enregistrés */ }
    const k = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector(".modal-bg, .pos-closed")) window.parent.postMessage({ type: "fermer-apercu-caisse" }, window.location.origin); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [props.apercu]);
  const caisse = props.caisses.find((c) => c.code === register) ?? props.caisses[0];
  const layout: PosLayout = apercuLayout ? { ...caisse.layout, ...apercuLayout, blocks: { ...caisse.layout.blocks, ...apercuLayout.blocks } } : caisse.layout;
  const OPT = caisse.opt;
  // Remise maxi : la plus petite entre le profil du vendeur et la fiche caisse (onglet Remise).
  const maxPct = Math.min(props.maxDiscountPct ?? 100, OPT.remise.ligneMaxPct);
  const maxPctT = reglage<boolean>(caisse.prefs, "remisePied") ? Math.min(props.maxDiscountPct ?? 100, OPT.remise.ticketMaxPct) : 0;
  const logoEcran = reglage<boolean>(caisse.prefs, "logoEcran");
  const modeLigne = reglage<string>(caisse.prefs, "ligneArticle");
  const modeLigneDim = reglage<string>(caisse.prefs, "ligneArticleDim");
  const libelleLigne = (p: { name: string; sku: string | null; parentId?: string | null }) => {
    const m = p.parentId ? modeLigneDim : modeLigne;
    return m === "reference" && p.sku ? p.sku : m === "libelle_reference" && p.sku ? `${p.name} · ${p.sku}` : p.name;
  };
  const B = { ...layout.blocks, discounts: layout.blocks.discounts && reglage<boolean>(caisse.prefs, "saisieRemises") && (maxPct > 0 || maxPctT > 0 || paliers(caisse.prefs).actif), park: layout.blocks.park && reglage<boolean>(caisse.prefs, "attenteActive") };
  const tooMuch = (d: number, base: number, m = maxPct) => m < 100 && d * 100 > base * m + 1;
  // Seuils de remise de la fiche caisse : au-delà de la limite du vendeur, accord d'un responsable ou d'un gérant (relu au serveur).
  const [accord, setAccord] = useState<{ email: string; password: string; pct: number; niveau: "responsable" | "gerant" } | null>(null);
  const [accordDem, setAccordDem] = useState<{ niveau: "responsable" | "gerant"; pct: number; appliquer: () => void } | null>(null);
  const [accordForm, setAccordForm] = useState({ email: "", password: "" });
  const [accordErr, setAccordErr] = useState("");
  /** "ok" : la remise passe ; "refus" : message affiché ; "attente" : la fenêtre d'accord est ouverte, `appliquer` sera rejouée. */
  function exiger(d: number, base: number, m: number, appliquer: () => void): "ok" | "refus" | "attente" {
    if (base <= 0 || d <= 0) return "ok";
    const ex = exigence(caisse.prefs, m, d, base);
    if (ex.niveau === "libre") return "ok";
    if (ex.niveau === "refus") { setFlash(m <= 0 ? "Tu n'as pas le droit de faire des remises." : `Remise limitée à ${ex.max} %.`); return "refus"; }
    const pct = (d * 100) / base;
    if (accord && accord.pct + 0.0001 >= pct && (accord.niveau === "gerant" || ex.niveau === "responsable")) return "ok";
    if (typeof navigator !== "undefined" && !navigator.onLine) { setFlash("Cette remise demande un accord : impossible hors connexion."); return "refus"; }
    setAccordForm({ email: "", password: "" }); setAccordErr("");
    setAccordDem({ niveau: ex.niveau, pct, appliquer });
    return "attente";
  }
  function validerAccord() {
    const dem = accordDem;
    if (!dem) return;
    startTransition(async () => {
      const r = await verifierAccordRemise(accordForm.email, accordForm.password, dem.pct, dem.niveau);
      if (!r.ok) { setAccordErr(r.error); return; }
      setAccord({ email: accordForm.email, password: accordForm.password, pct: dem.pct, niveau: dem.niveau });
      setAccordDem(null);
      dem.appliquer();
      setFlash(`Remise accordée par ${r.nom}.`);
    });
  }
  const MODES = OPT.complements.paiements.length ? settings.paymentMethods.filter((m) => OPT.complements.paiements.includes(m)) : settings.paymentMethods;
  const SALE = caisse.sale;
  const PREFS = caisse.prefs;
  const PV = PREFS.vendeur;
  const RENDU = PREFS.paiement.rendu;
  const vendeurPropose = PV.parDefaut && props.vendeurs.some((u) => u.id === PV.parDefaut) ? PV.parDefaut : props.meId;
  const [vendeur, setVendeur] = useState(vendeurPropose);
  const [vendeurMenu, setVendeurMenu] = useState(false);
  const vendeurRef = useRef<HTMLDivElement>(null);
  const nomVendeur = props.vendeurs.find((u) => u.id === vendeur)?.name ?? props.cashier;
  useEffect(() => {
    if (!vendeurMenu) return;
    const dehors = (e: MouseEvent) => { if (!vendeurRef.current?.contains(e.target as Node)) setVendeurMenu(false); };
    const clavier = (e: KeyboardEvent) => { if (e.key === "Escape") setVendeurMenu(false); };
    document.addEventListener("mousedown", dehors); document.addEventListener("keydown", clavier);
    return () => { document.removeEventListener("mousedown", dehors); document.removeEventListener("keydown", clavier); };
  }, [vendeurMenu]);
  // Vendeur d'une nouvelle ligne : 1re ligne du poste ou de l'en-tête, suivantes de l'en-tête ou de la ligne précédente.
  const vendeurLigne = (ls: Line[]) => (!PV.ligne ? undefined : ls.length ? (PV.repriseSuivant === "precedente" ? ls[ls.length - 1].vendeur ?? vendeur : vendeur) : PV.repriseLigne1 === "entete" ? vendeur : vendeurPropose);
  const IMP = { prefs: caisse.prefs, per: caisse.per };
  const [apercu, setApercu] = useState<{ id: string; number?: number } | null>(null);
  const [flash, setFlash] = useState("");
  // Hors connexion : tickets en file, état du réseau, blocage éventuel à l'envoi.
  const [enAttente, setEnAttente] = useState(0);
  const [apercuLocal, setApercuLocal] = useState<TicketLocal | null>(null);
  const [enLigne, setEnLigne] = useState(true);
  const [blocage, setBlocage] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [picker, setPicker] = useState<Product | null>(null);
  const [searchWin, setSearchWin] = useState<"article" | "client" | null>(null);
  const [cq, setCq] = useState<Record<string, string>>({});
  const T = props.tableInit;
  const R = props.rdvInit;
  const initLines = (): Line[] => {
    const src = T ? T.lines : props.devisInit ? (props.devisInit.lines as LigneInit[]) : props.resaInit ? (props.resaInit.lines as LigneInit[]) : R?.productId ? [{ productId: R.productId, quantity: 1, discountCents: 0 }] : [];
    return src.flatMap((l, i) => { const base = props.products.find((p) => p.id === l.productId); const product = base && l.supp ? { ...base, priceCents: base.priceCents + l.supp } : base; return product ? [{ key: Date.now() + i, product, quantity: l.quantity, discountCents: l.discountCents, ...(l.note ? { note: l.note } : {}), ...(l.opts ? { opts: l.opts } : {}), ...(l.supp ? { supp: l.supp } : {}), ...(l.env ? { env: l.env } : {}), ...(l.tenv ? { tenv: l.tenv } : {}), ...(l.tl ? { tl: l.tl } : {}), ...(l.tg ? { tg: l.tg } : {}), ...(l.orig ? { orig: l.orig } : {}), ...(l.fixed !== undefined ? { fixed: l.fixed } : {}) }] : []; });
  };
  const [lines, setLines] = useState<Line[]>(initLines);
  const [selected, setSelected] = useState<number | null>(null);
  const [buffer, setBuffer] = useState("");
  const [globalDiscount, setGlobalDiscount] = useState(T?.discountCents ?? 0);
  const [customerId, setCustomerId] = useState(T?.customerId ?? R?.customerId ?? props.resaInit?.customerId ?? props.devisInit?.customerId ?? SALE.defaultCustomerId);
  const [rdvId, setRdvId] = useState(R?.id ?? "");
  /** Réservation en cours de retrait : ses arrhes viennent en déduction (règlement « arrhes », sans espèces). */
  const [resa, setResa] = useState(props.resaInit ?? null);
  const [devisId, setDevisId] = useState(props.devisInit?.id ?? "");
  const [factureDevis, setFactureDevis] = useState(false);

  // Fiche client ouverte en fenêtre au-dessus de la vente (création ou consultation).
  const router = useRouter();
  const [clientWin, setClientWin] = useState<{ href: string; title: string } | null>(null);
  const [extra, setExtra] = useState<Record<string, string>>(
    T ? { service: "Sur place", ...Object.fromEntries(Object.entries(T.extra).filter(([k]) => k !== "plan" && !k.startsWith("fus_") && !k.startsWith("remise_"))), ...(props.partInit ? { partie: `${props.partInit.k + 1}/${props.partInit.n}` } : {}), table: T.code } : R ? { ...(R.prestataire ? { prestataire: R.prestataire } : {}) } : isResto ? { service: PREFS.defaultService } : {},
  );
  const tableMode = !!settings.modules.salle && !!extra.table;
  const [tableBusy, setTableBusy] = useState(false);
  const [sepWin, setSepWin] = useState(false);
  const [retourTable, setRetourTable] = useState(false);
  // Bon cuisine / bar : les lignes pas encore envoyées, par poste de préparation ; le bon ne montre ni prix ni TTC.
  const [bonWin, setBonWin] = useState<{ tout: boolean } | null>(null);
  const apresBon = useRef<null | "plan" | "addition">(null);
  const nonEnvoyees = lines.filter((l) => l.quantity > (l.env ?? 0));
  /** Imprimante d'un poste : périphérique « Imprimante ticket » de la caisse dont l'usage est Bons cuisine / Bons bar. */
  function imprimantePoste(poste: string): { nom: string; imp: Peripheriques["imprimante"] | null } {
    const d = (caisse.per.autres ?? []).find((x) => x.type === "imprimante" && x.r.usage === poste.toLowerCase());
    if (!d) return { nom: "imprimante du système", imp: null };
    const imp = { connexion: String(d.r.connexion ?? "systeme") as Peripheriques["imprimante"]["connexion"], nom: d.nom, adresse: String(d.r.adresse ?? ""), largeur: (Number(d.r.largeur) === 58 ? 58 : 80) as 58 | 80, charset: String(d.r.charset ?? "pc858") as Peripheriques["imprimante"]["charset"], coupe: d.r.coupe !== false, vitesse: 9600 };
    return { nom: d.nom || String(d.r.modele ?? "") || "imprimante", imp };
  }
  /** Bon par poste : l'article va sur le poste de l'article, chaque groupe d'options sur le poste choisi pour le groupe. */
  function postesBon(tout: boolean) {
    const m = new Map<string, { l: Line; qte: number; segs: string[] }[]>();
    const poser = (poste: string, e: { l: Line; qte: number; segs: string[] }) => m.set(poste, [...(m.get(poste) ?? []), e]);
    for (const l of lines) {
      const qte = tout ? l.quantity : l.quantity - (l.env ?? 0);
      if (qte <= 0) continue;
      const posteArt = l.product.poste === "Bar" ? "Bar" : "Cuisine";
      const parPoste = new Map<string, string[]>();
      for (const seg of (l.opts ?? "").split(" · ").filter(Boolean)) {
        const g = l.product.groupes?.find((x) => seg.startsWith(`${x.nom} : `));
        const dest = g?.poste ?? posteArt;
        // Formule à plusieurs temps : le bon indique le temps de chaque groupe (« Temps 2 · Plat : Poisson »).
        parPoste.set(dest, [...(parPoste.get(dest) ?? []), g?.temps ? `Temps ${g.temps} · ${seg}` : seg]);
      }
      const cle = (x: string) => Number(/^Temps (\d) · /.exec(x)?.[1] ?? 0);
      const tri = (a: string[]) => [...a].sort((x, y) => cle(x) - cle(y));
      poser(posteArt, { l, qte, segs: tri(parPoste.get(posteArt) ?? []) });
      for (const [dest, segs] of parPoste) if (dest !== posteArt) poser(dest, { l, qte, segs: tri(segs) });
    }
    return [...m.entries()];
  }
  const [bonMasque, setBonMasque] = useState<string[]>([]);
  async function imprimerBon() {
    const secs = postesBon(!!bonWin?.tout);
    const systeme: string[] = [];
    for (const [poste, items] of secs) {
      const { imp } = imprimantePoste(poste);
      if (imp && liaisonDirecte(imp)) {
        const txt = [`^=BON ${poste.toUpperCase()}`, `^${now}${extra.table ? ` - Table ${extra.table}` : ""}${extra.service ? ` - ${extra.service}` : ""}`, nomVendeur, "", ...items.flatMap(({ l, qte, segs }) => [`**${l.product.type === "poids" ? `${qte} kg` : `${qte} x`} ${l.product.name}`, ...segs.map((x) => `   ${x}`), ...(l.note ? [`   > ${l.note}`] : [])])];
        try { await envoyerEscpos(imp, ticketBytes(txt, imp)); } catch (e) { setFlash(`Bon ${poste.toLowerCase()} : ${e instanceof Error ? e.message : "envoi impossible"}`); systeme.push(poste); }
      } else systeme.push(poste);
    }
    if (systeme.length) { setBonMasque(secs.map(([p]) => p).filter((p) => !systeme.includes(p))); await new Promise((r) => setTimeout(r, 60)); window.print(); setBonMasque([]); }
    setLines((ls) => ls.map((l) => ({ ...l, env: l.quantity })));
    setBonWin(null);
  }
  useEffect(() => {
    if (apresBon.current && !bonWin) { const t = apresBon.current; apresBon.current = null; void envoyerTable(t); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, bonWin]);
  /** Range le ticket sur sa table (le serveur garde la commande) puis revient au plan de salle ou ouvre l'addition. */
  async function envoyerTable(then: "plan" | "addition", sansBon = false) {
    // Réglage de caisse « Imprimer le ticket cuisine » : le bon des nouvelles lignes est proposé avant de ranger la table.
    if (!sansBon && PREFS.printKitchen && isResto && nonEnvoyees.length) { apresBon.current = then; setBonWin({ tout: false }); return; }
    setTableBusy(true);
    const r = await saveTableTicket({ table: extra.table, covers: T?.covers ?? null, lines: lines.map((l) => ({ productId: l.product.id, quantity: l.quantity, discountCents: l.discountCents, note: l.note, opts: l.opts, supp: l.supp, env: l.env, tenv: l.tenv, tl: l.tl, tg: l.tg, orig: l.orig })), discountCents: globalDiscount, customerId: customerId || null, extra });
    setTableBusy(false);
    if (!r.ok) { setError(r.error); return; }
    if (then === "addition") { window.open(`/app/caisse/salle/addition?table=${encodeURIComponent(extra.table)}`, "_blank"); return; }
    router.push("/app/caisse/salle");
  }
  const [paying, setPaying] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [padOpen, setPadOpen] = useState(false); // pavé numérique sur téléphone
  const [showNote, setShowNote] = useState(false);
  const [modeleNote, setModeleNote] = useState<"note" | "devis">(reglage<string>(caisse.prefs, "devFormat") === "ticket" ? "note" : "devis");
  const [devisBusy, setDevisBusy] = useState(false);
  /** Devis A4 : pièce « devis » du négoce (numérotation propre) ; le panier n'est pas une vente. */
  async function devisA4() {
    if (!customerId) { setFlash("Choisis un client (Sélectionner un client) pour établir le devis A4."); return; }
    setDevisBusy(true);
    const w = window.open("about:blank", "_blank");
    // Remise sur le total répartie au prorata, comme à l'encaissement.
    const elig = lines.filter((l) => l.product.rp !== false && piedOk(l));
    const remise = Math.min(globalDiscount, eligibleSub);
    let reste = remise;
    const nets = new Map<number, number>(lines.map((l) => [l.key, lineNet(l)]));
    elig.forEach((l, i) => { const part = i === elig.length - 1 ? reste : Math.round((remise * lineNet(l)) / (eligibleSub || 1)); const ap = Math.min(part, nets.get(l.key)!, reste); nets.set(l.key, nets.get(l.key)! - ap); reste -= ap; });
    const r = await creerDevisCaisse({ customerId, lignes: lines.map((l) => ({ productId: l.product.id, quantity: l.quantity, netCents: nets.get(l.key)! })) });
    setDevisBusy(false);
    if (r.ok) { if (w) w.location.href = `/app/caisse/devis/${r.id}`; setShowNote(false); }
    else { w?.close(); setFlash(r.error); }
  }
  const [showParked, setShowParked] = useState(false);
  const [rechAttente, setRechAttente] = useState("");
  // « Proposer les tickets du client » : à la sélection d'un client, ses tickets en attente sont proposés (ticket en cours vide seulement).
  useEffect(() => {
    if (!customerId || customerId === SALE.defaultCustomerId || lines.length) return;
    if (reglage<boolean>(PREFS, "attenteActive") && reglage<boolean>(PREFS, "attenteClient") && parked.some((p) => p.customerId === customerId)) { setRechAttente(props.customers.find((c) => c.id === customerId)?.name ?? ""); setShowParked(true); }
  }, [customerId]); // eslint-disable-line react-hooks/exhaustive-deps
  const [flashOpen, setFlashOpen] = useState(false);
  // Échap ferme les fenêtres de consultation (recherche, client, choix, note, tickets en attente) ; jamais le règlement ni la vente enregistrée.
  const [sw, pk, nt, pr] = [searchWin, picker, showNote, showParked];
  useEffect(() => {
    if (!sw && !pk && !nt && !pr) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { setSearchWin(null); setPicker(null); setShowNote(false); setShowParked(false); } };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [sw, pk, nt, pr]);
  const [parked, setParked] = useState<Parked[]>([]);
  const [lastTicket, setLastTicket] = useState<string | null>(null);
  /** Montant saisi par mode de paiement (fenêtre Paiement : plusieurs modes sur un ticket, GYL 11 déc.). */
  const [montants, setMontants] = useState<Record<string, string>>({});
  // Pourboire (restauration, services) : saisi à l'encaissement, enregistré à part, hors ticket et hors TVA.
  const [pourboire, setPourboire] = useState("");
  const [pourboireMode, setPourboireMode] = useState<"carte" | "especes">("carte");
  const pourboireActif = props.metier === "restauration" || props.metier === "services";
  const [bonCode, setBonCode] = useState(""); // N° du bon d'avoir (règlement « avoir »)
  const [modeActif, setModeActif] = useState<string>("");
  /** Montant mis automatiquement (reste à payer) : la première touche du pavé le remplace. */
  const [remplace, setRemplace] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ id: string; number: number; change: number; ref?: string; local?: TicketLocal } | null>(null);
  // Part d'addition réglée : retour à la table (ou au plan de salle si toutes les parts sont réglées).
  useEffect(() => { if (retourTable && !done && !apercu && !paying) { setRetourTable(false); router.push(`/app/caisse?table=${encodeURIComponent(extra.table ?? "")}`); } }, [retourTable, done, apercu, paying, router, extra.table]);
  // Arrivée sur une part : la fenêtre de paiement s'ouvre toute seule.
  useEffect(() => { if (props.partInit) { const t = window.setTimeout(() => ouvrirPaiement(), 150); return () => window.clearTimeout(t); } // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [pending, startTransition] = useTransition();
  const [now, setNow] = useState("");
  const catsRef = useRef<HTMLDivElement>(null);
  const { ref: asideRef, replie: paveReplie } = usePaveReplie<HTMLElement>(layout.lignesTicket ?? 0);

  useEffect(() => {
    // Caisse fixée par le poste de travail ; sinon, seul un gérant peut en choisir une autre sur cet appareil.
    const saved = props.poste?.caisseCode ?? (props.canChooseCaisse ? window.localStorage.getItem("caisse_poste") : null);
    const found = props.caisses.find((c) => c.code === saved || c.label === saved);
    if (found) {
      setRegister(found.code);
      if (!T && !R) {
        setCustomerId(found.sale.defaultCustomerId);
        if (isResto) setExtra({ service: found.prefs.defaultService });
      }
    }
    const ouvrirAttente = new URLSearchParams(window.location.search).get("attente") === "1";
    if (T || R || props.resaInit || props.devisInit || ouvrirAttente) window.history.replaceState(null, "", "/app/caisse");
    // Tickets en attente : en base, communs à tous les postes (repris depuis n'importe quelle caisse).
    lirePreference("caisse_attente").then((v) => {
      if (Array.isArray(v)) {
        // Historisation : les tickets en attente plus anciens que le nombre de jours réglé sont retirés (0 = pas de limite).
        const jours = reglage<number>(PREFS, "attenteJours");
        const limite = jours > 0 ? new Date(Date.now() - jours * 86400000).toISOString().slice(0, 10) : "";
        const garde = (v as Parked[]).filter((t) => !limite || !t.jour || t.jour >= limite);
        const sansId = garde.some((t) => !t.id);
        for (const t of garde) if (!t.id) t.id = crypto.randomUUID();
        setParked(garde);
        if (garde.length !== v.length || sansId) ecrirePreference("caisse_attente", garde).catch(() => {});
        // Brouillons restés d'un jour à l'autre : signalés à l'ouverture de la caisse.
        const aujourdhui = new Date().toISOString().slice(0, 10);
        const anciens = garde.filter((t) => t.jour && t.jour < aujourdhui).length;
        if (anciens) setFlash(`${anciens} ticket(s) en attente d'un jour précédent : reprends-les ou abandonne-les avant la fermeture.`);
        if (ouvrirAttente || anciens) setShowParked(true);
      }
      else {
        // Reprise des anciens tickets gardés dans ce navigateur.
        try { const old = JSON.parse(window.localStorage.getItem("caisse_attente") ?? "[]"); if (Array.isArray(old) && old.length) { setParked(old); ecrirePreference("caisse_attente", old); } } catch { /* ignore */ }
      }
      window.localStorage.removeItem("caisse_attente");
    }).catch(() => {});
    setLastTicket(window.localStorage.getItem("caisse_dernier"));
    const tick = () => setNow(new Date().toLocaleString("fr-FR", { timeZone: "Europe/Paris", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }));
    tick();
    const t = window.setInterval(tick, 30000);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveParked = (list: Parked[]) => { setParked(list); ecrirePreference("caisse_attente", list).catch(() => {}); };
  const catColor = (id: string | null) => props.categories.find((c) => c.id === id)?.color ?? "#64748b";

  // Un code-barres scanné (principal ou autre code) désigne directement la bonne déclinaison.
  const scanned = search ? props.products.find((p) => p.barcode === search.trim() || p.codes?.includes(search.trim())) : undefined;
  const visible = scanned ? [scanned] : props.products.filter((p) => {
    if (search) {
      const q = search.toLowerCase();
      if (p.parentId) return false;
      return p.name.toLowerCase().includes(q) || p.sku?.toLowerCase() === q || !!p.keywords?.toLowerCase().includes(q);
    }
    return !p.parentId && (!cat || p.categoryId === cat);
  });
  // Touches d'articles paramétrées pour la caisse (ordre, touches vides) ; la recherche garde l'affichage habituel.
  const tuiles = search || scanned ? visible : touchesDe(layout, cat, visible, props.products);
  const variantsOf = (id: string) => props.products.filter((p) => p.parentId === id);
  const choose = (p: Product) => (p.hasVariants ? setPicker(p) : add(p));

  const lineGross = (l: Line) => (l.fixed !== undefined ? l.fixed : Math.round(l.product.priceCents * l.quantity));
  // Promotions en vigueur (heure, établissement de la caisse, client du ticket), recalculées à chaque changement.
  const RP = props.reglagesPromo ?? REGLAGES_PROMO_DEFAUT;
  const promoRes = useMemo(() => {
    const cu = props.customers.find((c) => c.id === customerId);
    return appliquerPromos(
      props.promos ?? [],
      lines.map((l) => ({
        key: String(l.key), productId: l.product.id, parentId: l.product.parentId ?? null, qty: l.quantity, prixCents: l.product.priceCents,
        poids: l.product.type === "poids", remisableLigne: l.product.rl !== false, remisablePied: l.product.rp !== false, manuelCents: l.discountCents,
        attrs: l.product.attrs ?? { categoryId: l.product.categoryId, famille: "", rayon: "", marque: "", fournisseur: "", collection: "" },
      })),
      { instant: instantParis(), etablissement: caisse?.etablissement ?? "", depot: caisse?.depot ?? "", client: cu ? { id: cu.id, fidele: !!cu.fidele } : null },
      RP,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, customerId, caisse?.etablissement, caisse?.depot, now, props.promos]);
  const promoLigne = (l: Line) => promoRes.lignes[String(l.key)];
  const promoDe = (l: Line) => promoLigne(l)?.cents ?? 0;
  const manuelDe = (l: Line) => promoLigne(l)?.manuelCents ?? Math.min(l.discountCents, lineGross(l));
  const lineNet = (l: Line) => lineGross(l) - promoDe(l) - manuelDe(l);
  const subtotal = lines.reduce((s, l) => s + lineNet(l), 0);
  // La remise sur le total ne porte que sur les articles qui l'acceptent (comme au serveur).
  const piedSurRemisees = reglage<boolean>(PREFS, "remisePiedSurRemisees") !== false;
  const piedOk = (l: Line) => piedSurRemisees || manuelDe(l) === 0;
  const eligibleSub = lines.filter((l) => l.product.rp !== false && piedOk(l) && (RP.remiseManuelle || !promoLigne(l)?.promos.length)).reduce((s, l) => s + lineNet(l), 0);
  const total = Math.max(0, subtotal - Math.min(globalDiscount, eligibleSub));
  const arrhesDue = resa ? Math.min(resa.arrhesCents, total) : 0;
  const avecArrhes = (l: Payment[]): Payment[] => (arrhesDue > 0 ? [{ method: "arrhes", amountCents: arrhesDue }, ...l.filter((p) => p.method !== "arrhes")] : l);
  const payments: Payment[] = avecArrhes(MODES.filter((m) => parseEuros(montants[m]) > 0).map((m) => ({ method: m, amountCents: parseEuros(montants[m]), ...(m === "avoir" ? { bon: bonCode.trim() } : {}) })));
  const paid = payments.reduce((s, p) => s + p.amountCents, 0);
  // Arrondi des espèces (fiche caisse > Remises) : seule la part espèces est arrondie ; le total du ticket reste exact.
  const PAS = pasCaisse(PREFS);
  const arrondiDe = (pays: Payment[]) => { const c = pays.filter((p) => p.method === RENDU).reduce((s, p) => s + p.amountCents, 0); return c > 0 ? arrondiSur(total - (pays.reduce((s, p) => s + p.amountCents, 0) - c), PAS) : 0; };
  // « Arrondir le montant remisé » : une remise saisie en % est arrondie au même pas que les espèces.
  const arrondiMontantRemise = (c: number) => (PAS > 0 && reglage<boolean>(PREFS, "arrondiRemise") === true ? Math.round(c / PAS) * PAS : c);
  const arrondi = arrondiDe(payments);
  const due = Math.max(0, total + arrondi - paid);
  const change = Math.max(0, paid - total - arrondi);
  const itemCount = lines.reduce((n, l) => n + (l.product.type === "poids" ? 1 : l.quantity), 0);
  const qtyInCart = (id: string) => lines.filter((l) => l.product.id === id || l.product.parentId === id).reduce((n, l) => n + (l.product.type === "poids" ? 1 : l.quantity), 0);
  const sel = lines.find((l) => l.key === selected) ?? null;

  /** Le pavé sert de quantité (avant de toucher un article) ou de montant (avant un moyen de paiement). */
  const takeBuffer = () => {
    const v = Number(buffer.replace(",", "."));
    setBuffer("");
    return v > 0 ? v : null;
  };

  function add(p: Product, og?: { opts: string; supp: number }) {
    if (p.groupes?.length && og === undefined) { setGrpWin({ p, i: 0, sel: [] }); return; }
    if (p.priceCents === 0 && SALE.zeroPriceControl !== "aucun") {
      if (SALE.zeroPriceControl === "bloquer") { setFlash(`« ${p.name} » a un prix à zéro : vente bloquée sur cette caisse.`); return; }
      if (!window.confirm(`« ${p.name} » a un prix à zéro. L'ajouter quand même ?`)) return;
    }
    setFlash("");
    const n = takeBuffer();
    if (p.type === "poids") {
      let kg = n;
      if (!kg) {
        const w = window.prompt(`Poids de « ${p.name} » en kg (ex. 0,350)`, "1");
        kg = Number(String(w ?? "").replace(",", "."));
      }
      if (!kg || kg <= 0) return;
      const key = Date.now();
      setLines((ls) => [...ls, { key, product: p, quantity: kg!, discountCents: 0, vendeur: vendeurLigne(ls) }]);
      setSelected(key);
      return;
    }
    if (p.serie) {
      // Article suivi par numéro de série : une ligne par numéro, saisi ou scanné.
      const v = window.prompt(`Numéro de série de « ${p.name} » (saisis ou scanne)`, "");
      const num = String(v ?? "").trim().toUpperCase();
      if (!num) { setFlash(`Numéro de série obligatoire pour « ${p.name} ».`); return; }
      if (lines.some((l) => l.product.id === p.id && l.serie === num)) { setFlash(`Le numéro ${num} est déjà sur le ticket.`); return; }
      const key = Date.now();
      setLines((ls) => [...ls, { key, product: p, quantity: 1, discountCents: 0, serie: num, vendeur: vendeurLigne(ls) }]);
      setSelected(key);
      return;
    }
    const q = n ? Math.max(1, Math.round(n)) : 1;
    // Vente sans stock (fiche caisse › Gestion).
    if (settings.modules.stock && p.stock !== null && OPT.gestion.stockNegatif !== "autoriser" && p.stock - qtyInCart(p.id) - q < 0) {
      if (OPT.gestion.stockNegatif === "bloquer") { setFlash(`« ${p.name} » : stock insuffisant (${p.stock}), vente bloquée sur cette caisse.`); return; }
      if (!window.confirm(`« ${p.name} » : stock insuffisant (${p.stock}). L'ajouter quand même ?`)) return;
    }
    setLines((ls) => {
      const i = SALE.autoNewLine || og ? -1 : ls.findIndex((l) => l.product.id === p.id && !l.discountCents && !l.note);
      if (i >= 0) { setSelected(ls[i].key); return ls.map((l, j) => (j === i ? { ...l, quantity: l.quantity + q } : l)); }
      const key = Date.now();
      setSelected(key);
      return [...ls, { key, product: og?.supp ? { ...p, priceCents: p.priceCents + og.supp } : p, quantity: q, discountCents: 0, ...(og?.opts ? { opts: og.opts } : {}), ...(og?.supp ? { supp: og.supp } : {}), vendeur: vendeurLigne(ls) }];
    });
  }
  // Groupes d'options (restauration) : une fenêtre par groupe, dans l'ordre, puis la ligne reçoit les choix en note.
  const [grpWin, setGrpWin] = useState<{ p: Product; i: number; sel: string[][] } | null>(null);
  function grpValider(choisis: string[]) {
    if (!grpWin) return;
    const gs = grpWin.p.groupes ?? [];
    const sel = [...grpWin.sel, choisis];
    if (grpWin.i + 1 < gs.length) { setGrpWin({ ...grpWin, i: grpWin.i + 1, sel }); return; }
    const opts = gs.map((g, k) => (sel[k]?.length ? `${g.nom} : ${sel[k].join(", ")}` : "")).filter(Boolean).join(" · ");
    const supp = gs.reduce((t, g, k) => t + (sel[k] ?? []).reduce((a, n) => a + (g.choix.find((c) => c.nom === n)?.supp ?? 0), 0), 0);
    const p = grpWin.p;
    setGrpWin(null);
    add(p, { opts, supp });
  }

  function changeQty(key: number, delta: number) {
    setLines((ls) =>
      ls.flatMap((l) => {
        if (l.key !== key) return [l];
        if (l.serie && delta > 0) return [l];
        const q = l.quantity + delta;
        return q <= 0 ? [] : [{ ...l, quantity: q }];
      }),
    );
  }
  // Menu d'une ligne du panier (clic droit ou appui long) : avant validation seulement, la vente enregistrée n'est jamais touchée.
  const [menuLigne, setMenuLigne] = useState<{ key: number; x: number; y: number } | null>(null);
  const appui = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dupliquerLigne = (key: number) => setLines((ls) => { const i = ls.findIndex((l) => l.key === key); if (i < 0 || ls[i].serie) return ls; const k = Date.now(); setSelected(k); return [...ls.slice(0, i + 1), { ...ls[i], key: k }, ...ls.slice(i + 1)]; });
  const removeLine = (key: number | null) => { if (key === null) return; setLines((ls) => ls.filter((l) => l.key !== key)); setSelected(null); };

  function setQtyFromBuffer() {
    const n = takeBuffer();
    if (!sel || !n) return;
    if (sel.serie) { setFlash("Article suivi par numéro de série : une ligne par numéro."); return; }
    setLines((ls) => ls.map((l) => (l.key === sel.key ? { ...l, quantity: l.product.type === "poids" ? n : Math.max(1, Math.round(n)) } : l)));
  }

  const promoBloque = (key: number) => {
    const l = lines.find((x) => x.key === key);
    if (RP.remiseManuelle || !l || !(promoLigne(l)?.ligneCents ?? 0)) return false;
    setFlash(`« ${l.product.name} » est en promotion : pas de remise en plus.`);
    return true;
  };
  function lineDiscount(key: number | null) {
    if (key === null || promoBloque(key)) return;
    const v = window.prompt("Remise sur la ligne (en € ou en %, ex. 2 ou 10%)", "");
    if (v === null) return;
    const l0 = lines.find((l) => l.key === key);
    if (!l0) return;
    const gross = lineGross(l0);
    const d = v.trim().endsWith("%")
      ? arrondiMontantRemise(Math.round((gross * Number(v.replace("%", "").replace(",", "."))) / 100))
      : parseEuros(v);
    // Fiche caisse > Gestion > Motifs de démarque : motif demandé (et obligatoire si réglé) quand une remise est saisie ; il est gardé dans la note de la ligne.
    let motif = "";
    if (reglage<boolean>(PREFS, "saisieDemarque") && d > 0) {
      const liste = String(reglage(PREFS, "motifsAutorises") ?? "").split(/[;,\n]/).map((x) => x.trim()).filter(Boolean);
      const defaut = reglage<boolean>(PREFS, "conserverMotif") ? dernierMotif.current : "";
      const r = window.prompt(liste.length ? `Motif de démarque (numéro ou texte) :\n${liste.map((m, i) => `${i + 1} = ${m}`).join("\n")}` : "Motif de démarque", defaut);
      if (r === null) return;
      const t = r.trim();
      motif = liste.length ? (liste[Number(t) - 1] ?? liste.find((m) => m.toLowerCase() === t.toLowerCase()) ?? "") : t;
      if (t && liste.length && !motif) { setFlash("Motif de démarque non autorisé."); return; }
      if (!motif && reglage<boolean>(PREFS, "demarqueObligatoire")) { setFlash("Motif de démarque obligatoire."); return; }
      if (motif) dernierMotif.current = motif;
    }
    const sansMotif = (n?: string) => (n ?? "").split(" · ").filter((x) => !x.startsWith("Démarque : ")).join(" · ");
    const appliquer = () => setLines((ls) => ls.map((l) => {
      if (l.key !== key) return l;
      const note = [sansMotif(l.note), d > 0 && motif ? `Démarque : ${motif}` : ""].filter(Boolean).join(" · ");
      return { ...l, discountCents: Math.max(0, Math.min(d, gross)), note: note || undefined };
    }));
    if (exiger(d, gross, maxPct, appliquer) === "ok") appliquer();
  }
  const dernierMotif = useRef("");
  const AFF_REM = reglage<boolean>(PREFS, "affichageRemises") !== false; // fiche caisse > Remises : affichage des remises dans le panier
  const PU_NET = reglage<string>(PREFS, "puGrille") === "net"; // PU de la grille : prix net de remise ou prix brut
  // Fiche caisse > Gestion > Remises > « Majoration de prix » : le prix unitaire d'une ligne peut être relevé (au plus 100 % du prix de l'article). 0 = retire la majoration.
  const MAJ = reglage<boolean>(PREFS, "majoration") === true && !tableMode;
  function lineMajoration(key: number | null) {
    if (key === null) return;
    const l0 = lines.find((l) => l.key === key);
    if (!l0) return;
    const base = l0.product.priceCents - (l0.maj ?? 0);
    const v = window.prompt("Majoration du prix unitaire (en € ou en %, ex. 2 ou 10% ; 0 pour retirer)", l0.maj ? enEuros(l0.maj) : "");
    if (v === null) return;
    const m = v.trim().endsWith("%") ? Math.round((base * Number(v.replace("%", "").replace(",", "."))) / 100) : parseEuros(v);
    if (!(m >= 0) || m > base) { setFlash("Majoration refusée : entre 0 et 100 % du prix de l'article."); return; }
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, product: { ...l.product, priceCents: base + m }, maj: m || undefined } : l)));
  }
  const offer = (key: number | null) => { if (key === null || promoBloque(key)) return; if (maxPct < 100 || !OPT.remise.offrir) { setFlash("Offrir un article n'est pas autorisé ici."); return; } setLines((ls) => ls.map((l) => (l.key === key ? { ...l, discountCents: lineGross(l) } : l))); };

  function lineNote(key: number) {
    const current = lines.find((l) => l.key === key)?.note ?? "";
    const v = window.prompt("Instructions spéciales (ex. sans oignons, bien cuit…)", current);
    if (v === null) return;
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, note: v.trim() || undefined } : l)));
  }

  function askGlobalDiscount() {
    const v = window.prompt("Remise sur le ticket (en € ou en %, ex. 5 ou 10%)", "");
    if (v === null) return;
    if (eligibleSub <= 0) { setFlash("Aucun article de ce ticket n'accepte de remise sur le total."); return; }
    const d = v.trim().endsWith("%")
      ? arrondiMontantRemise(Math.round((eligibleSub * Number(v.replace("%", "").replace(",", "."))) / 100))
      : parseEuros(v);
    const appliquer = () => setGlobalDiscount(Math.max(0, Math.min(d, eligibleSub)));
    if (exiger(d, eligibleSub, maxPctT, appliquer) === "ok") appliquer();
  }

  const enEuros = (c: number) => (c / 100).toFixed(2).replace(".", ",");
  /** Ouvre la fenêtre Paiement (plusieurs modes possibles). */
  function ouvrirPaiement(depart?: Record<string, string>, actif?: string) {
    if (!lines.length) return;
    setMontants(depart ?? {});
    setModeActif(actif ?? MODES[0] ?? "");
    setPaying(true);
  }
  /** Met le reste à payer sur un mode (en plus de ce qui y est déjà). */
  function resteSur(m: string) {
    const deja = parseEuros(montants[m]);
    const autres = paid - deja;
    const r0 = Math.max(0, total - autres);
    const r = m === RENDU ? r0 + arrondiSur(r0, PAS) : r0;
    setMontants({ ...montants, [m]: r ? enEuros(r) : "" });
    setModeActif(m);
    setRemplace(m);
  }
  function touche(k: string) {
    if (!modeActif) return;
    const v = remplace === modeActif && k !== "⌫" ? "" : montants[modeActif] ?? "";
    setRemplace("");
    const n = k === "⌫" ? v.slice(0, -1) : k === "C" ? "" : k === "," && v.includes(",") ? v : (v + k).slice(0, 9);
    setMontants({ ...montants, [modeActif]: n });
  }

  /** Bouton de paiement direct (GYL 11 déc.) : un clic règle tout le reste à payer avec ce mode (ou le montant du pavé), sans fenêtre.
   *  Seul « Paiement » ouvre la fenêtre multi-modes. Un montant saisi inférieur au total ne peut pas solder : la fenêtre s'ouvre alors. */
  function quickPay(method: string) {
    if (!lines.length) return;
    const n = takeBuffer();
    const aRegler = total - arrhesDue;
    if (arrhesDue > 0 && aRegler <= 0) { validate([]); return; }
    const duEsp = aRegler + (method === RENDU ? arrondiSur(aRegler, PAS) : 0);
    const amount = n ? Math.round(n * 100) : duEsp;
    // Un bon d'avoir se règle avec son numéro : la fenêtre de paiement le demande.
    if (method === "avoir") { ouvrirPaiement({ [method]: enEuros(Math.min(amount, aRegler)) }, method); return; }
    if (amount < duEsp) {
      const reste = MODES.find((m) => m !== method && m === RENDU) ?? MODES.find((m) => m !== method);
      ouvrirPaiement({ [method]: enEuros(amount) }, reste ?? method);
      return;
    }
    if (amount > duEsp && method !== RENDU) { setError(`Seul le mode « ${libellePaiement(settings, RENDU)} » peut dépasser le total.`); return; }
    validate([{ method, amountCents: amount }]);
  }

  function reset() {
    setPourboire("");
    setLines([]);
    setSelected(null);
    setBuffer("");
    setGlobalDiscount(0);
    setAccord(null);
    setCustomerId(SALE.defaultCustomerId);
    if (PV.reprise !== "dernier") setVendeur(vendeurPropose);
    if (SALE.gridPreposition) { setCat(null); setSearch(""); }
    setFlash("");
    setMontants({});
    setBonCode("");
    setPaying(false);
    setCartOpen(false);
    setError("");
    setExtra(isResto ? { service: PREFS.defaultService } : {});
    setRdvId("");
    setResa(null);
    setDevisId("");
  }
  const askReset = () => { if (!PREFS.confirmEmpty || window.confirm("Vider le ticket en cours ?")) reset(); };

  /** Brouillon du ticket en cours (ni stock, ni numéro, ni chaîne NF525 : il n'existe qu'à l'encaissement). */
  function brouillon(): Parked {
    const at = new Date().toLocaleTimeString("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" });
    return { id: crypto.randomUUID(), at, lines, globalDiscount, customerId, extra, jour: new Date().toISOString().slice(0, 10), caisse: caisse.code };
  }
  /** Bon provisoire d'un ticket en attente : « NON VALIDÉ, ceci n'est pas un ticket » ; aucun numéro, aucun règlement. */
  function bonProvisoire(t: Parked) {
    const esc = (x: string) => x.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
    const client = props.customers.find((c) => c.id === t.customerId)?.name ?? "";
    t = { ...t, lines: t.lines.map((l) => { const cur = props.products.find((p) => p.id === l.product.id); return { ...l, product: cur ? (l.supp ? { ...cur, priceCents: cur.priceCents + l.supp } : cur) : l.product }; }) }; // prix du jour, supplément des options compris
    const tot = Math.max(0, t.lines.reduce((a, l) => a + Math.round(l.product.priceCents * l.quantity) - l.discountCents, 0) - t.globalDiscount);
    const lignes = t.lines.map((l) => `<tr><td>${esc(l.product.name)}<br><small>${l.quantity} × ${euros(l.product.priceCents)}${l.discountCents > 0 ? ` (remise −${euros(l.discountCents)})` : ""}</small></td><td class="d">${euros(Math.round(l.product.priceCents * l.quantity) - l.discountCents)}</td></tr>`).join("");
    const html = `<!doctype html><html><head><meta charset="utf-8"><style>@page{size:80mm auto;margin:0}body{margin:0;width:80mm;box-sizing:border-box;padding:4mm;font:9.4px/1.3 "Courier New",monospace}.c{text-align:center}.nv{border:3px solid #000;font-weight:800;font-size:17px;padding:4px;margin:0 0 4px}table{width:100%;border-collapse:collapse}td{vertical-align:top;padding:1px 0}td.d{text-align:right}hr{border:none;border-top:1px dashed #000}small{font-size:.9em}</style></head><body><div class="c nv">NON VALIDÉ</div><div class="c"><b>Bon provisoire : ceci n'est pas un ticket</b></div><hr>${esc(props.shopName ?? "")}<br>Édité le ${new Date().toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}<br>Ticket en attente de ${esc(t.at)}${t.extra.table ? `<br>Table ${esc(t.extra.table)}` : ""}${client ? `<br>Client : ${esc(client)}` : ""}<hr><table>${lignes}</table><hr><table><tr><td><b>TOTAL À PAYER</b></td><td class="d"><b>${euros(tot)}</b></td></tr></table><hr><div class="c">Aucun règlement enregistré.<br>Prix au jour de l'édition ; le ticket sera numéroté à l'encaissement.</div></body></html>`;
    const f = document.createElement("iframe");
    f.style.cssText = "position:fixed;width:0;height:0;border:0;visibility:hidden";
    f.srcdoc = html;
    f.onload = () => { f.contentWindow?.print(); window.setTimeout(() => f.remove(), 60000); };
    document.body.appendChild(f);
  }
  function park() {
    if (!lines.length) return;
    const t = brouillon();
    saveParked([...parked, t]);
    if (reglage<boolean>(PREFS, "attenteActive") && reglage<boolean>(PREFS, "attenteImprime")) bonProvisoire(t);
    reset();
  }
  /** Bouton « Attente » : confirmation sauf si la fiche caisse la supprime (« Mise en attente sans confirmation »). */
  function parkBouton() {
    if (!lines.length) return;
    if (!reglage<boolean>(PREFS, "attenteSansConfirmation") && !window.confirm("Mettre le ticket en attente ?")) return;
    park();
  }
  /** « Fermer » la caisse avec un ticket en cours : mis en attente automatiquement quand la fiche caisse le demande. */
  async function quitter(e: React.MouseEvent<HTMLAnchorElement>) {
    if (!lines.length || !reglage<boolean>(PREFS, "attenteAuto") || !reglage<boolean>(PREFS, "attenteActive")) return;
    e.preventDefault();
    try { await ecrirePreference("caisse_attente", [...parked, brouillon()]); } catch { /* ticket gardé à l'écran */ return; }
    window.location.assign("/app");
  }
  function resume(i: number) {
    const t = parked[i];
    if (lines.length) park();
    // Prix relus à la reprise : ceux du jour (fiche article actuelle) remplacent ceux de la mise en attente.
    let modifies = 0;
    // Le prix gardé comprend le supplément des options (l.supp) : on compare et on relit prix de base + supplément.
    const frais = t.lines.map((l) => { const cur = props.products.find((p) => p.id === l.product.id); const supp = l.supp ?? 0; if (cur && cur.priceCents !== l.product.priceCents - supp) modifies++; return cur ? { ...l, product: supp ? { ...cur, priceCents: cur.priceCents + supp } : cur } : l; });
    if (modifies) setFlash(`Prix mis à jour à la reprise : ${modifies} article(s).`);
    setLines(frais); setGlobalDiscount(t.globalDiscount); setCustomerId(t.customerId); setExtra(t.extra);
    saveParked(parked.filter((_, j) => j !== i).concat(lines.length ? [] : []));
    setShowParked(false);
  }

  /** Ticket fait sans réseau : totaux de la copie locale (promotions comprises), chaîne de la caisse, mise en file. */
  async function venteHorsLigne(pays: Payment[]) {
    if (pays.some((p) => p.method === "avoir")) { setError("Le règlement par bon d'avoir demande le serveur : indisponible hors connexion."); return; }
    if (lines.some((l) => l.product.serie)) { setError("Article à numéro de série : vente impossible hors connexion."); return; }
    // Remise sur le total répartie au prorata des lignes qui l'acceptent, comme au serveur.
    const elig = lines.filter((l) => l.product.rp !== false && piedOk(l) && (RP.remiseManuelle || !promoLigne(l)?.promos.length));
    const remise = Math.min(globalDiscount, eligibleSub);
    let reste = remise;
    const totaux = new Map<number, number>();
    lines.forEach((l) => totaux.set(l.key, lineNet(l)));
    elig.forEach((l, i) => {
      const part = i === elig.length - 1 ? reste : Math.round((remise * lineNet(l)) / (eligibleSub || 1));
      const ap = Math.min(part, totaux.get(l.key)!, reste);
      totaux.set(l.key, totaux.get(l.key)! - ap);
      reste -= ap;
    });
    const lignes = lines.map((l) => {
      const t = totaux.get(l.key)!;
      return { productId: l.product.id, label: l.product.name, quantity: l.quantity, unitPriceCents: l.product.priceCents, vatRate: l.product.vat ?? 0, discountCents: lineGross(l) - t, totalCents: t, ...(l.note ? { note: l.note } : {}), ...(l.opts ? { options: l.opts } : {}) };
    });
    const vat = lignes.reduce((s, l) => s + Math.round(l.totalCents - l.totalCents / (1 + l.vatRate / 10000)), 0);
    // Seules les espèces peuvent dépasser le total (rendu) : le règlement espèces est ramené au net.
    const arr = arrondiDe(pays);
    let rendu = pays.reduce((s, p) => s + p.amountCents, 0) - total - arr;
    const reglements = pays.map((p) => { if (p.method === RENDU && rendu > 0) { const garde = Math.max(0, p.amountCents - rendu); rendu -= p.amountCents - garde; return { method: p.method, amountCents: garde }; } return { method: p.method, amountCents: p.amountCents }; }).filter((p) => p.amountCents > 0);
    const r = await enregistrerHorsLigne(caisse.code, {
      lines: lignes, payments: reglements, totalCents: total, vatCents: vat, customerId: customerId || null, clientNom: props.customers.find((c) => c.id === customerId)?.name,
      extra: { ...Object.fromEntries(Object.entries(extra).filter(([, v]) => v)), ...(arr ? { arrondi: String(arr) } : {}), ...((PV.entete || vendeur !== props.meId) && vendeur ? { vendeur } : {}), ...(props.caisses.length > 1 || caisse.label !== "Caisse 1" ? { caisse: caisse.label } : {}) },
    });
    if (!r.ok) { setError(r.error); return; }
    const monnaie = pays.reduce((s, p) => s + p.amountCents, 0) - total - arr;
    reset();
    setFlash(`Ticket ${refLocale(r.ticket)} enregistré hors connexion (envoi au retour du réseau).`);
    // Aperçu et impression : le ticket est refait sur le poste avec le gabarit gardé (en-tête, mise en page, libellés).
    const g = await lireGabarit(caisse.code);
    const local: TicketLocal | undefined = g ? { data: donneesTicketLocal(r.ticket, g), mise: g.mise, lignes: lignesTicketLocal(r.ticket, g), copies: g.copies, etroit: g.largeur === 58 } : undefined;
    setDone({ id: "", number: r.ticket.number, ref: refLocale(r.ticket), change: Math.max(0, monnaie), local });
    if (local) {
      const tiroir = tiroirAOuvrir(PREFS, caisse.per, pays.map((p) => p.method));
      const auto = PREFS.printEnabled && PREFS.autoPrint;
      if (auto && PREFS.apercu === "auto") { setApercuLocal(local); if (tiroir) ouvrirTiroir(IMP, true).then((m) => m && setFlash(m)); }
      else if (auto) imprimerTicket("", IMP, { tiroir, local: { lignes: local.lignes, navigateur: () => window.print() } }).then((m) => m && setFlash(m));
      else if (tiroir) ouvrirTiroir(IMP, true).then((m) => m && setFlash(m));
    }
    setEnAttente((n) => n + 1);
    if (!SALE.pauseBeforeNext && monnaie <= 0) window.setTimeout(() => setDone(null), 1800);
  }

  function validate(direct?: Payment[]) {
    setError("");
    const pays = direct ? avecArrhes(direct) : payments;
    if (SALE.customerThresholdCents > 0 && total >= SALE.customerThresholdCents && !customerId) {
      setError(`Au-delà de ${euros(SALE.customerThresholdCents)}, il faut choisir un client sur cette caisse.`);
      return;
    }
    if (extra.service === "Livraison" && !customerId && reglage<boolean>(PREFS, "livrerClient")) { setError("Une vente à livrer demande un client : choisis-le avant de valider."); return; }
    let livraison = extra.livraison ?? "";
    if (extra.service === "Livraison" && customerId && !livraison) {
      const cl = props.customers.find((c) => c.id === customerId);
      const a = window.prompt("Adresse de livraison", cl?.adresse ?? "");
      if (a === null) return;
      livraison = a.trim();
    }
    if (PV.obligatoire && PV.entete && !vendeur) { setError("Choisis le vendeur du ticket : sa saisie est obligatoire sur cette caisse."); return; }
    if (PV.obligatoire && PV.ligne && lines.some((l) => !l.vendeur)) { setError("Chaque ligne doit avoir son vendeur : sa saisie est obligatoire sur cette caisse."); return; }
    startTransition(async () => {
      const facturerDevis = !!devisId && !!props.devisInit?.facturer;
      const links = { table: tableMode ? extra.table : undefined, ...(props.partInit ? { partie: props.partInit.k } : {}), rdv: rdvId || undefined, devis: devisId || undefined, facture: facturerDevis || undefined, ...(pourboireActif && parseEuros(pourboire) > 0 ? { pourboire: { amountCents: parseEuros(pourboire), method: pourboireMode } } : {}) };
      // Hors connexion : le ticket est fait avec les prix de la copie locale et envoyé au retour du réseau.
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        if (props.partInit) { setError("Le règlement d'une part d'addition demande la connexion au serveur."); return; }
        if (resa) { setError("Le retrait d'une réservation demande la connexion au serveur."); return; }
        if (pourboireActif && parseEuros(pourboire) > 0) setFlash("Pourboire non enregistré : il demande la connexion au serveur.");
        await venteHorsLigne(pays); return;
      }
      let r;
      try { r = await createSale({
        lines: lines.map((l) => ({ productId: l.product.id, quantity: l.quantity, discountCents: l.discountCents, note: l.note, ...(l.fixed !== undefined ? { partTotalCents: l.fixed } : {}), ...(l.opts ? { options: l.opts } : {}), ...(l.supp ? { supplementCents: l.supp } : {}), ...(l.maj ? { majorationCents: l.maj } : {}), ...(l.serie ? { serie: l.serie } : {}), ...(PV.ligne && l.vendeur ? { vendeur: l.vendeur } : {}) })),
        discountCents: globalDiscount,
        payments: pays,
        customerId: customerId || null,
        caisseCode: caisse.code,
        ...(accord ? { accord: { email: accord.email, password: accord.password } } : {}),
        extra: { ...Object.fromEntries(Object.entries({ ...extra, ...(livraison ? { livraison } : {}) }).filter(([, v]) => v)), ...(devisId && props.devisInit?.ref ? { devis: props.devisInit.ref } : {}), ...((PV.entete || vendeur !== props.meId) && vendeur ? { vendeur } : {}), ...(props.caisses.length > 1 || caisse.label !== "Caisse 1" ? { caisse: caisse.label } : {}), ...(resa ? { reservationId: resa.id } : {}) },
      }, links); } catch { if (resa) { setError("Connexion perdue : le retrait de la réservation n'a pas été enregistré."); return; } await venteHorsLigne(pays); return; }
      if (!r.ok) {
        setError(r.error);
        return;
      }
      rafraichirEtat(caisse.code);
      reset();
      if (props.partInit) setRetourTable(true);
      setDevisId("");
      window.localStorage.setItem("caisse_dernier", r.id);
      setLastTicket(r.id);
      setDone({ id: r.id, number: r.number, change: r.change });
      const tiroir = tiroirAOuvrir(PREFS, caisse.per, pays.map((p) => p.method));
      const auto = PREFS.printEnabled && PREFS.autoPrint;
      if (facturerDevis) {
        // Devis facturé en caisse : le ticket encaissé est édité tout de suite en Facture A4 (même numéro, règlements du ticket).
        setFactureDevis(true);
        setApercu({ id: r.id, number: r.number });
        if (tiroir) ouvrirTiroir(IMP, true).then((m) => m && setFlash(m));
      } else if (auto && PREFS.apercu === "auto") {
        setApercu({ id: r.id, number: r.number });
        if (tiroir) ouvrirTiroir(IMP, true).then((m) => m && setFlash(m));
      } else if (auto) {
        imprimerTicket(r.id, IMP, { tiroir }).then((m) => m && setFlash(m));
      } else if (tiroir) {
        ouvrirTiroir(IMP, true).then((m) => m && setFlash(m));
      }
      if (!SALE.pauseBeforeNext && !r.change) window.setTimeout(() => setDone(null), 1800);
    });
  }

  const boutons = (layout.boutons ?? []).filter((b) => b.actif && (b.type !== "fonction" || b.key !== "attente" || B.park) && (b.type !== "article" || props.products.some((p) => p.id === b.productId)));
  const keypad = useMemo(() => ["7", "8", "9", "4", "5", "6", "1", "2", "3", "C", "0", ","], []);
  // Présence du poste (Administration › Caisses connectées) et prise en compte des réglages changés ailleurs.
  const versionRef = useRef("");
  const [majReglages, setMajReglages] = useState(false);
  useEffect(() => {
    let posteId = "";
    try { posteId = window.localStorage.getItem("poste_id") ?? ""; if (!posteId) { posteId = crypto.randomUUID(); window.localStorage.setItem("poste_id", posteId); } } catch { posteId = `${Date.now()}`; }
    const appareil = `${navigator.platform || ""} · ${window.screen.width}×${window.screen.height} · ${navigator.userAgent.match(/(Edg|Chrome|Firefox|Safari)\/[\d.]+/)?.[0] ?? ""}`;
    if (props.apercu) return;
    let fini = false;
    const signal = () => signalerPoste({ poste: posteId, caisse: caisse.code, type: "caisse", appareil }).then((r) => {
      if (fini || !r.version) return;
      if (!versionRef.current) versionRef.current = r.version;
      else if (r.version !== versionRef.current) { versionRef.current = r.version; setMajReglages(true); }
    }).catch(() => {});
    signal();
    const t = window.setInterval(signal, 20000);
    const bye = () => { quitterPoste(posteId).catch(() => {}); };
    window.addEventListener("pagehide", bye);
    return () => { fini = true; window.clearInterval(t); window.removeEventListener("pagehide", bye); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caisse.code]);
  // Réglages modifiés (back office ou autre poste) : appliqués tout de suite si aucun ticket n'est en cours.
  useEffect(() => {
    if (majReglages && !lines.length && !done && !paying) { setMajReglages(false); router.refresh(); }
  }, [majReglages, lines.length, done, paying, router]);
  // Hors connexion : service worker (page de la caisse disponible sans réseau), état de la chaîne, envoi de la file.
  useEffect(() => {
    if (props.apercu) return;
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    setEnLigne(navigator.onLine);
    let fini = false;
    const compter = () => toutesLesFiles().then((f) => { if (!fini) setEnAttente(f.length); }).catch(() => {});
    const envoyer = async () => {
      if (!navigator.onLine) return;
      const b = await envoyerFile().catch(() => null);
      if (!b || fini) return;
      setBlocage(b.bloque ?? "");
      if (b.envoyes) router.refresh();
      compter();
      if (!b.restants) rafraichirEtat(caisse.code);
    };
    rafraichirEtat(caisse.code);
    rafraichirGabarit(caisse.code);
    compter();
    envoyer();
    const haut = () => { setEnLigne(true); envoyer(); };
    const bas = () => setEnLigne(false);
    window.addEventListener("online", haut);
    window.addEventListener("offline", bas);
    const t = window.setInterval(envoyer, 15000);
    return () => { fini = true; window.clearInterval(t); window.removeEventListener("online", haut); window.removeEventListener("offline", bas); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caisse.code]);
  // Ouverture automatique de la journée (fiche caisse › Journées).
  const autoTente = useRef<string>("");
  const journeeOuverte = !!props.apercu || props.openCaisses.includes(caisse.code);
  const auto = OPT.journees.ouverture === "automatique";
  useEffect(() => {
    if (journeeOuverte || !auto || autoTente.current === caisse.code) return;
    autoTente.current = caisse.code;
    ouvrirJourneeAuto(caisse.code).then((r) => { if (r.ok) router.refresh(); }).catch(() => {});
  }, [journeeOuverte, auto, caisse.code, router]);
  // Verrouillage après inactivité (fiche caisse › Gestion).
  const [verrou, setVerrou] = useState(false);
  const derniereAction = useRef(Date.now());
  useEffect(() => {
    const min = OPT.gestion.verrouillageMin;
    if (!min) return;
    const bouge = () => { derniereAction.current = Date.now(); };
    window.addEventListener("pointerdown", bouge);
    window.addEventListener("keydown", bouge);
    const t = window.setInterval(() => { if (Date.now() - derniereAction.current > min * 60000) setVerrou(true); }, 15000);
    return () => { window.removeEventListener("pointerdown", bouge); window.removeEventListener("keydown", bouge); window.clearInterval(t); };
  }, [OPT.gestion.verrouillageMin]);
  // Rappel de fermeture de la journée à l'heure prévue.
  const hhmm = now ? new Date().toLocaleTimeString("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" }) : "";
  const aFermer = !!OPT.journees.heureFermeture && journeeOuverte && hhmm >= OPT.journees.heureFermeture;
  const [reglagesWin, setReglagesWin] = useState<{ href: string; title: string } | null>(null);
  // Opérations de caisse (Paramètres › Opérations de caisse), liées à un mode de paiement.
  const OPS = operationsCaisse(settings).filter((o) => o.actif);
  const [opWin, setOpWin] = useState(false);
  const [opForm, setOpForm] = useState({ code: "", montant: "", reglement: "", commentaire: "", err: "" });
  const opChoisie = OPS.find((o) => o.code === opForm.code);
  async function validerOperation() {
    const m = parseEuros(opForm.montant);
    if (!opChoisie) return setOpForm({ ...opForm, err: "Choisis une opération." });
    const r = await enregistrerOperationCaisse({ caisse: caisse.code, operation: opChoisie.code, montantCents: m, reglement: opForm.reglement || modesOperation(settings, opChoisie)[0] || opChoisie.mode, commentaire: opForm.commentaire });
    if (!r.ok) return setOpForm({ ...opForm, err: r.error ?? "Erreur" });
    setOpWin(false);
    setFlash(`Opération « ${opChoisie.label} » enregistrée (${opChoisie.sens === "sortie" ? "-" : "+"}${euros(m)}).`);
    if ((opForm.reglement || opChoisie.mode) === "especes") ouvrirTiroir(IMP).catch(() => {});
  }
  const ouvrirOps = () => { setOpForm({ code: OPS[0]?.code ?? "", montant: "", reglement: OPS[0]?.mode ?? "", commentaire: "", err: "" }); setOpWin(true); };

  // Réservation client avec arrhes (GYL 16 déc.) : le panier est mis de côté pour un client, rien n'est vendu avant le retrait.
  const [resaWin, setResaWin] = useState<"" | "nouvelle" | "liste" | "recu">("");
  const [resaForm, setResaForm] = useState({ retrait: "", arrhes: "", reglement: "especes", note: "", err: "" });
  const [resaListe, setResaListe] = useState<ResaVue[]>([]);
  const [resaBusy, setResaBusy] = useState(false);
  const [resaAnnul, setResaAnnul] = useState("");
  const [resaRecu, setResaRecu] = useState<{ number: number; client: string; retrait: string; total: number; arrhes: number; lignes: { nom: string; qty: number; net: number }[]; reglement: string } | null>(null);
  const jourPlus = (n: number) => new Date(Date.now() + n * 86400000).toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" });
  const resaRef = (n: number) => `R-${String(n).padStart(6, "0")}`;
  async function chargerReservations() { try { setResaListe(await listerReservations()); } catch { setResaListe([]); } }
  const ouvrirReservation = () => {
    setResaForm({ retrait: jourPlus(0), arrhes: "", reglement: MODES.includes("especes") ? "especes" : MODES[0] ?? "especes", note: "", err: "" });
    setResaAnnul("");
    chargerReservations();
    setResaWin(lines.length && !resa ? "nouvelle" : "liste");
  };
  async function validerReservation() {
    if (!customerId) return setResaForm({ ...resaForm, err: "Choisis un client (Sélectionner un client) pour réserver." });
    const arrhes = parseEuros(resaForm.arrhes);
    if (arrhes > total) return setResaForm({ ...resaForm, err: `Les arrhes ne peuvent pas dépasser le total (${euros(total)}).` });
    setResaBusy(true);
    // Remise sur le total répartie au prorata, comme à l'encaissement.
    const elig = lines.filter((l) => l.product.rp !== false && piedOk(l));
    let reste = Math.min(globalDiscount, eligibleSub);
    const nets = new Map<number, number>(lines.map((l) => [l.key, lineNet(l)]));
    elig.forEach((l, i) => { const part = i === elig.length - 1 ? reste : Math.round((Math.min(globalDiscount, eligibleSub) * lineNet(l)) / (eligibleSub || 1)); const ap = Math.min(part, nets.get(l.key)!, reste); nets.set(l.key, nets.get(l.key)! - ap); reste -= ap; });
    let r;
    try { r = await creerReservation({ customerId, caisse: caisse.code, retraitLe: resaForm.retrait, arrhesCents: arrhes, reglement: resaForm.reglement, note: resaForm.note, lignes: lines.map((l) => ({ productId: l.product.id, quantity: l.quantity, netCents: nets.get(l.key)! })) }); }
    catch { r = { ok: false as const, error: "Réservation impossible sans connexion au serveur." }; }
    setResaBusy(false);
    if (!r.ok) return setResaForm({ ...resaForm, err: r.error });
    setResaRecu({ number: r.number, client: props.customers.find((c) => c.id === customerId)?.name ?? "", retrait: resaForm.retrait, total, arrhes, reglement: arrhes > 0 ? libellePaiement(settings, resaForm.reglement) : "", lignes: lines.map((l) => ({ nom: l.product.name, qty: l.quantity, net: nets.get(l.key)! })) });
    reset();
    setResaWin("recu");
    if (arrhes > 0 && resaForm.reglement === "especes") ouvrirTiroir(IMP).catch(() => {});
    router.refresh();
  }
  async function annulerResa(id: string, arrhes: "rembourser" | "garder") {
    setResaBusy(true);
    const r = await annulerReservation({ id, caisse: caisse.code, arrhes });
    setResaBusy(false);
    if (!r.ok) return setResaForm({ ...resaForm, err: r.error });
    setResaForm({ ...resaForm, err: "" }); setResaAnnul("");
    setFlash(arrhes === "rembourser" ? "Réservation annulée, arrhes remboursées (opération RA)." : "Réservation annulée.");
    chargerReservations(); router.refresh();
  }
  const payIcon = (m: string, size = 20) => (m === "especes" ? <Banknote size={size} /> : m === "cb" ? <CreditCard size={size} /> : <Wallet size={size} />);
  const scrollCats = (d: number) => catsRef.current?.scrollBy({ left: d * 240, behavior: "smooth" });

  return (
    <div className={`pos${props.apercu ? " pos-apercu" : ""}`} style={layout.largeurTicket ? ({ "--tk-w": `${layout.largeurTicket}px` } as React.CSSProperties) : undefined}>
      {props.apercu && (
        <div className="pos-apercu-bandeau" role="status">
          <b>Aperçu en taille réelle</b><span>réglages en cours, rien n&apos;est enregistré ni encaissé</span>
          <button type="button" onClick={() => window.parent.postMessage({ type: "fermer-apercu-caisse" }, window.location.origin)}><X size={16} /> Fermer (Échap)</button>
        </div>
      )}
      {verrou && (
        <div className="pos-closed pos-verrou" role="dialog" aria-label="Caisse verrouillée">
          <div className="card">
            <h2 style={{ marginTop: 0 }}>Caisse verrouillée</h2>
            <button className="btn btn-primary btn-lg" onClick={() => { derniereAction.current = Date.now(); setVerrou(false); }}>Reprendre</button>
          </div>
        </div>
      )}
      {opWin && (
        <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && setOpWin(false)}>
          <div className="modal op-caisse" role="dialog" aria-modal="true" aria-label="Opération de caisse">
            <h2 style={{ marginTop: 0 }}>Opération de caisse</h2>
            <div className="field"><label htmlFor="op_code">Opération</label>
              <select id="op_code" value={opForm.code} onChange={(e) => { const o = OPS.find((x) => x.code === e.target.value); setOpForm({ ...opForm, code: e.target.value, reglement: o ? modesOperation(settings, o)[0] ?? o.mode : "" }); }}>
                {OPS.map((o) => <option key={o.code} value={o.code}>{o.abrev ? `${o.abrev} · ` : ""}{o.label} ({o.sens === "sortie" ? "sortie" : "entrée"}, {libellePaiement(settings, o.mode)})</option>)}
              </select>
            </div>
            <div className="field"><label htmlFor="op_montant">Montant (€)</label><input id="op_montant" inputMode="decimal" autoFocus value={opForm.montant} onChange={(e) => setOpForm({ ...opForm, montant: e.target.value })} /></div>
            {opChoisie && modesOperation(settings, opChoisie).length > 1 && (
              <div className="field"><label htmlFor="op_reglement">Règlement</label>
                <select id="op_reglement" value={opForm.reglement} onChange={(e) => setOpForm({ ...opForm, reglement: e.target.value })}>
                  {modesOperation(settings, opChoisie).map((m) => <option key={m} value={m}>{libellePaiement(settings, m)}</option>)}
                </select>
              </div>
            )}
            <div className="field"><label htmlFor="op_comm">Commentaire{opChoisie?.commentaire ? "" : " (facultatif)"}</label><input id="op_comm" maxLength={200} value={opForm.commentaire} onChange={(e) => setOpForm({ ...opForm, commentaire: e.target.value })} /></div>
            {opForm.err && <p className="error">{opForm.err}</p>}
            <div className="row"><button className="btn btn-primary" onClick={validerOperation}>Valider</button><button className="btn" onClick={() => setOpWin(false)}>Annuler</button></div>
          </div>
        </div>
      )}
      {reglagesWin && <FicheWindow win={reglagesWin} onClose={(changed) => { setReglagesWin(null); if (changed) router.refresh(); }} />}
      {!journeeOuverte && auto && (
        <div className="pos-closed" role="dialog" aria-label="Ouverture de la journée"><div className="card"><h2 style={{ marginTop: 0 }}>Ouverture de la journée…</h2></div></div>
      )}
      {!journeeOuverte && !auto && (
        <div className="pos-closed" role="dialog" aria-label="Journée non ouverte">
          <div className="card">
            <h2 style={{ marginTop: 0 }}>Journée non ouverte</h2>
            <p className="muted">Avant de vendre sur « {caisse.label} », il faut ouvrir la journée (date, vendeur, fonds de caisse).</p>
            <Link className="btn btn-primary btn-lg" href={`/app/journee/ouverture?caisse=${caisse.code}`}>Ouvrir la journée</Link>
          </div>
        </div>
      )}
      <header className="pos-bar">
        <Link href="/app/module/encaissement" className="pos-bar-btn" title="Menu Encaissement (rubriques)"><LayoutGrid size={20} /><span>Menu</span></Link>
        <div className="pos-bar-shop"><b>{props.shopName} <span className="badge-beta">{MENTION_VERSION}</span></b><small>{now}</small></div>
        {(!enLigne || enAttente > 0) && <span className="hl-etat" role="status" data-alerte={!enLigne || !!blocage}>{!enLigne ? "Hors connexion" : blocage ? "Envoi bloqué" : "Envoi en cours"}{enAttente > 0 ? ` · ${enAttente} ticket${enAttente > 1 ? "s" : ""} à envoyer` : ""}</span>}
        <span className="spacer" />
        {isResto && (
          <div className="pos-bar-service">
            {["Sur place", "À emporter", "Livraison"].map((sv) => (
              <button key={sv} className={extra.service === sv ? "on" : ""} onClick={() => setExtra({ ...extra, service: sv })}>{sv}</button>
            ))}
            {settings.modules.salle ? (
              extra.table ? <span className="pos-bar-table">Table {extra.table}</span> : null
            ) : (
              <input placeholder="N° table" value={extra.table ?? ""} onChange={(e) => setExtra({ ...extra, table: e.target.value })} inputMode="numeric" />
            )}
          </div>
        )}
        {aFermer && <Link href="/app/journee/fermeture" className="pos-bar-btn pos-bar-alerte" title={`Fermeture prévue à ${OPT.journees.heureFermeture}`}><Clock size={20} /><span>Fermer la journée</span></Link>}
        {majReglages && lines.length > 0 && <span className="pos-bar-maj" title="Réglages de la caisse modifiés : appliqués après ce ticket">Réglages à jour après ce ticket</span>}
        {props.peutReserver && !isResto && <button type="button" className="pos-bar-btn" title="Réserver des articles pour un client (arrhes possibles)" onClick={ouvrirReservation}><Bookmark size={20} /><span>Réservation</span></button>}
        {props.canSetup && OPT.gestion.parametrageCaisse && <button type="button" className="pos-bar-btn" title="Paramétrage de cette caisse" onClick={() => setReglagesWin({ href: `/app/parametres/caisses/fiche?code=${caisse.code}`, title: `Caisse ${caisse.label}` })}><Settings size={20} /><span>Réglages</span></button>}
        {settings.modules.salle && <Link href="/app/caisse/salle" className="pos-bar-btn pos-bar-mod" title="Plan de salle : tables libres et occupées"><Armchair size={20} /><span>Tables</span></Link>}
        {settings.modules.planning && <Link href="/app/caisse/planning" className="pos-bar-btn pos-bar-mod" title="Planning des rendez-vous"><CalendarClock size={20} /><span>Planning</span></Link>}
        {props.caisses.length > 1 && props.canChooseCaisse ? (
          <select
            className="pos-bar-select"
            value={register}
            onChange={(e) => {
              const c = props.caisses.find((x) => x.code === e.target.value)!;
              setRegister(c.code);
              window.localStorage.setItem("caisse_poste", c.code);
              setCustomerId(c.sale.defaultCustomerId);
              if (isResto) setExtra({ ...extra, service: c.prefs.defaultService });
            }}
            title="Caisse de cet appareil"
          >
            {props.caisses.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
          </select>
        ) : (
          <span className="pos-bar-caisse" title={props.poste ? `Poste « ${props.poste.name} » : caisse fixée par le gérant` : "Caisse fixée par le gérant"}>
            {caisse.label}{props.poste ? ` · ${props.poste.name}` : ""}
          </span>
        )}
        {props.peutChangerVendeur && props.vendeurs.length > 1 ? (
          <div className="pos-bar-user pos-bar-user-choix" ref={vendeurRef}>
            <button type="button" className="pos-vendeur-btn" aria-haspopup="listbox" aria-expanded={vendeurMenu} title="Choisir un autre vendeur" onClick={() => setVendeurMenu((o) => !o)}>
              <small>Vendeur</small><b>{nomVendeur}</b>
            </button>
            {vendeurMenu && (
              <ul className="pos-vendeur-liste" role="listbox" aria-label="Vendeurs">
                {props.vendeurs.map((u) => (
                  <li key={u.id}><button type="button" role="option" aria-selected={u.id === vendeur} className={u.id === vendeur ? "on" : ""} onClick={() => { setVendeur(u.id); setVendeurMenu(false); }}>{u.name}</button></li>
                ))}
              </ul>
            )}
          </div>
        ) : <div className="pos-bar-user"><small>Vendeur</small><b>{nomVendeur}</b></div>}
        <Link href="/app" onClick={quitter} className="pos-bar-close" title="Fermer la caisse"><Power size={18} /><span>Fermer</span></Link>
        {props.fenetre && !props.apercu && <CommandesFenetre arret={props.fenetre.arret} />}
      </header>
      {props.message && <div className="pos-message">📣 {props.message}</div>}

      <section className="pos-left">
        {logoEcran && props.logo && props.logo.where !== "ticket" && <Watermark logo={props.logo} />}
        <div className="pos-search-ligne">
        <div className="pos-search">
          <Search size={19} />
          <input
            placeholder="Rechercher ou scanner…" title="Rechercher un article ou scanner un code-barres"
            value={search}
            onChange={(e) => setSearch(SALE.forceUppercase ? e.target.value.toUpperCase() : e.target.value)}
            onDoubleClick={() => setSearchWin("article")}
            onKeyDown={(e) => {
              if (e.key === "Enter" && visible.length === 1) {
                choose(visible[0]);
                setSearch("");
              }
            }}
          />
        </div>
        <div className="pos-search-btns">
          <button type="button" className="btn btn-sm" onClick={() => setSearchWin("article")}><Search size={16} /> Recherche article</button>
          {settings.modules.clients && (
            <>
              <button type="button" className="btn btn-sm" onClick={() => setSearchWin("client")}><UserRound size={16} /> Sélectionner un client</button>
              <button type="button" className="btn btn-sm" disabled={!customerId} title={customerId ? "Ouvrir la fiche du client" : "Choisis d'abord un client"} onClick={() => setClientWin({ href: `/app/clients/fiche?id=${customerId}`, title: "Fiche client" })}>Client</button>
              <button type="button" className="btn btn-sm" onClick={() => setClientWin({ href: "/app/clients/fiche", title: "Nouveau client" })}>+ Nouveau client</button>
              {customerId && (
                <span className="pos-client-chip">
                  <UserRound size={15} /><b>{props.customers.find((c) => c.id === customerId)?.name ?? "Client"}</b>
                  <button type="button" className="icon-btn" aria-label="Retirer le client" onClick={() => setCustomerId("")}><X size={15} /></button>
                </span>
              )}
            </>
          )}
        </div>
        </div>
        <div
          className={`pos-grid size-${layout.tileSize}${layout.lignesTouches ? " lignes-fixes" : ""}`}
          style={{ ...(layout.columns ? { gridTemplateColumns: `repeat(${layout.columns}, minmax(0, 1fr))` } : {}), ...(layout.lignesTouches ? { "--lignes": layout.lignesTouches } : {}) } as React.CSSProperties}
        >
          {tuiles.map((p, i) => {
            if (!p) return <span key={`vide-${i}`} className="pos-product-vide" aria-hidden />;
            const n = qtyInCart(p.id);
            return (
              <button key={p.id} className="pos-product" style={{ "--cat": catColor(p.categoryId) } as React.CSSProperties} onClick={() => choose(p)}>
                {n > 0 && <span className="qty-badge">{n}</span>}
                {layout.showThumb && <span className="thumb">{p.name.charAt(0).toUpperCase()}</span>}
                <span className="name">{p.name}</span>
                <span className="foot">
                  <span>
                    <span className="price">{euros(p.priceCents)}</span>
                    {p.type === "poids" && <small> /kg</small>}
                  </span>
                  {p.stock !== null && settings.modules.stock && OPT.complements.afficherStock && (
                    <small className={p.stock <= 0 ? "out" : ""}>Stock {p.stock}</small>
                  )}
                </span>
              </button>
            );
          })}
          {!visible.length && <p className="muted">Aucun article. Ajoute-en dans « Articles ».</p>}
        </div>

        <div className="pos-catbar">
          <button className="arrow" onClick={() => scrollCats(-1)} aria-label="Catégories précédentes"><ChevronLeft size={22} /></button>
          <div className="pos-cats" ref={catsRef}>
            <button className={!cat ? "active" : ""} style={!cat ? { background: "#0e3a5f" } : {}} onClick={() => setCat(null)}>
              Tout
            </button>
            {props.categories.map((c) => (
              <button
                key={c.id}
                className={cat === c.id ? "active" : ""}
                style={cat === c.id ? { background: c.color } : {}}
                onClick={() => setCat(c.id)}
              >
                <span className="dot" style={{ background: c.color }} />
                {c.name}
              </button>
            ))}
          </div>
          <button className="arrow" onClick={() => scrollCats(1)} aria-label="Catégories suivantes"><ChevronRight size={22} /></button>
        </div>

        {boutons.length > 0 && (
          <div className="pos-funcs" style={{ gridTemplateColumns: `repeat(${layout.colonnesBoutons ?? 3}, minmax(0, 1fr))` }}>
            {boutons.map((f, i) => {
              const style = { "--fc": f.color, ...(f.largeur && f.largeur > 1 ? { gridColumn: `span ${Math.min(f.largeur, layout.colonnesBoutons ?? 3)}` } : {}) } as React.CSSProperties;
              if (f.type === "vide") return <span key={i} className="pos-func-vide" style={style} aria-hidden />;
              if (f.type === "article") {
                const p = props.products.find((x) => x.id === f.productId)!;
                return <button key={i} style={style} className="pos-func-art" onClick={() => choose(p)}><ShoppingCart size={18} />{f.label || p.name}</button>;
              }
              const key = f.key!;
              const icon = FUNC_ICONS[key];
              const href = FUNC_LINKS[key];
              if (href) return <Link key={i} href={href} style={style}>{icon}{f.label}</Link>;
              if (key === "dernier")
                return <button key={i} style={style} onClick={() => lastTicket && setApercu({ id: lastTicket })} disabled={!lastTicket}>{icon}{f.label}</button>;
              if (key === "tiroir")
                return (
                  <button key={i} style={style} disabled={!props.canDrawer} title={props.canDrawer ? undefined : "Droit « ouvrir le tiroir » non accordé"}
                    onClick={async () => {
                      const r = await ouvertureTiroir(caisse.code);
                      if (!r.ok) return setFlash(r.error ?? "");
                      const m = await ouvrirTiroir(IMP);
                      setFlash(m || "Tiroir ouvert (noté dans le journal des évènements).");
                    }}>{icon}{f.label}</button>
                );
              if (key === "flash") return <button key={i} style={style} onClick={() => setFlashOpen(true)} disabled={!props.canFlash} title={props.canFlash ? undefined : "Droit « Flash stock » non accordé"}>{icon}{f.label}</button>;
              if (key === "operations") return <button key={i} style={style} onClick={ouvrirOps} disabled={!OPS.length}>{icon}{f.label}</button>;
              if (key === "offrir") return <button key={i} style={style} onClick={() => offer(selected)} disabled={!sel}>{icon}{f.label}</button>;
              return <button key={i} style={style} onClick={() => setShowParked(true)} disabled={!parked.length}>{icon}{f.label}{parked.length ? ` (${parked.length})` : ""}</button>;
            })}
          </div>
        )}
      </section>

      {flashOpen && <FlashStock onClose={() => setFlashOpen(false)} />}

      <button className="pos-cartbar" onClick={() => setCartOpen(true)} aria-label="Voir le ticket">
        <ShoppingCart size={22} />
        <span className="count">{itemCount}</span>
        <span>Ticket</span>
        <span className="spacer" />
        <span className="total">{euros(total)}</span>
      </button>

      <aside className={`pos-right ${cartOpen ? "open" : ""}${layout.lignesTicket ? " lignes-ticket" : ""}${paveReplie ? " lignes-hautes" : ""}`} ref={asideRef} style={layout.lignesTicket ? ({ "--ltk": layout.lignesTicket } as React.CSSProperties) : undefined}>
        <div className="pos-sheet-head">
          <button className="icon-btn" onClick={() => setCartOpen(false)} aria-label="Fermer le ticket"><ChevronDown size={24} /></button>
          <b>Ticket en cours</b>
        </div>

        <div className="tk">
          <div className="tk-head"><span>Qté</span><span>Article</span><span className="r">TTC</span></div>
          <div className="pos-cart">
            {flash && <p className={/^(Tiroir ouvert|Opération|Client :|Ticket .+ enregistré)/.test(flash) ? "ok" : "error"} style={{ margin: ".6rem" }}>{flash}</p>}
            {!lines.length && (
              <div className="cart-empty">
                {logoEcran && props.logo && props.logo.where !== "articles" ? <img src={props.logo.url} alt="" className={`tk-logo size-${props.logo.size}`} style={{ opacity: Math.min(1, props.logo.opacity / 100 + 0.25) }} /> : <ShoppingCart size={40} />}
                <div>Le ticket est vide.</div>
                <small>Touchez un article pour l&apos;ajouter.</small>
              </div>
            )}
            {lines.map((l) => {
              const gross = lineGross(l);
              const manuel = manuelDe(l);
              return (
                <div key={l.key} className={`cart-line ${selected === l.key ? "sel" : ""}`} onClick={() => setSelected(l.key)}
                  onContextMenu={(e) => { e.preventDefault(); setSelected(l.key); setMenuLigne({ key: l.key, x: e.clientX, y: e.clientY }); }}
                  onTouchStart={(e) => { const t0 = e.touches[0]; appui.current = setTimeout(() => { setSelected(l.key); setMenuLigne({ key: l.key, x: t0.clientX, y: t0.clientY }); }, 600); }}
                  onTouchEnd={() => { if (appui.current) clearTimeout(appui.current); }} onTouchMove={() => { if (appui.current) clearTimeout(appui.current); }}>
                  <span className="q">{l.product.type === "poids" ? `${l.quantity.toLocaleString("fr-FR")} kg` : l.quantity}</span>
                  <span className="a">
                    <b>{libelleLigne(l.product)}</b>
                    <small>
                      {SALE.showBasePrice && <>{euros(PU_NET ? Math.round(lineNet(l) / (l.quantity || 1)) : l.product.priceCents)}{l.product.type === "poids" ? "/kg" : ""}</>}
                      {AFF_REM && (promoLigne(l)?.promos ?? []).map((p) => <span key={p.id} className="disc promo"> · {p.nom} −{euros(p.cents)}</span>)}
                      {AFF_REM && manuel > 0 && <span className="disc"> · {manuel >= gross - promoDe(l) ? "offert" : `remise ${euros(manuel)}`}</span>}
                    </small>
                    {l.maj ? <span className="note">Majoré de +{euros(l.maj)} / unité</span> : null}{l.opts && <span className="note opts"><ChefHat size={13} /> {l.opts}{l.supp ? ` (+${euros(l.supp)})` : ""}</span>}{l.note && <span className="note"><NotebookPen size={13} /> {l.note}</span>}{l.serie && <span className="note">N° de série {l.serie}</span>}
                  </span>
                  <b className="r">{euros(lineNet(l))}</b>
                  {selected === l.key && (
                    <span className="line-tools" onClick={(e) => e.stopPropagation()}>
                      {l.product.type !== "poids" && (
                        <span className="stepper">
                          <button onClick={() => changeQty(l.key, -1)} aria-label="Diminuer"><Minus size={16} /></button>
                          <span>{l.quantity}</span>
                          <button onClick={() => changeQty(l.key, 1)} aria-label="Augmenter"><Plus size={16} /></button>
                        </span>
                      )}
                      <span className="spacer" />
                      {PV.ligne && props.vendeurs.length > 0 && (
                        <select className="line-vendeur" aria-label="Vendeur de la ligne" value={l.vendeur ?? ""} onChange={(e) => setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, vendeur: e.target.value || undefined } : x)))}>
                          {!PV.obligatoire && <option value="">—</option>}
                          {props.vendeurs.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                        </select>
                      )}
                      {isResto && (
                        <button className={`line-btn ${l.note ? "on" : ""}`} onClick={() => lineNote(l.key)} title="Instructions spéciales"><NotebookPen size={16} /></button>
                      )}
                      {B.discounts && <button className="line-btn" onClick={() => lineDiscount(l.key)} title="Remise sur la ligne"><Percent size={16} /></button>}
                      <button className="line-btn" onClick={() => offer(l.key)} title="Offrir"><Gift size={16} /></button>
                      <button className="line-btn danger" onClick={() => removeLine(l.key)} title="Supprimer"><Trash2 size={16} /></button>
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="tk-totals">
          <div className="box"><small>Total{promoRes.totalCents > 0 ? ` (promos −${euros(promoRes.totalCents)})` : ""}{globalDiscount > 0 ? ` (remise −${euros(Math.min(globalDiscount, eligibleSub))})` : ""}</small><b>{euros(total)}</b></div>
          <div className="box due"><small>À payer · {itemCount} art.</small><b>{euros(total)}</b></div>
          {isResto ? (
            <div className="note-duo">
              {B.note && <button className="note-btn" onClick={() => setShowNote(true)} disabled={!lines.length}><Printer size={18} />Note</button>}
              <button className="note-btn cuisine-btn" onClick={() => setBonWin({ tout: nonEnvoyees.length === 0 })} disabled={!lines.length} title="Envoyer les nouvelles lignes en cuisine ou au bar"><ChefHat size={18} />Cuisine{nonEnvoyees.length ? ` (${nonEnvoyees.length})` : ""}</button>
            </div>
          ) : B.note && <button className="note-btn" onClick={() => setShowNote(true)} disabled={!lines.length}><Printer size={20} />Devis / note</button>}
        </div>

        <div className={`tk-pad${padOpen ? " pad-open" : ""}`}>
          <div className="tk-actions">
            {B.keypad && <button type="button" className="tk-padbtn" onClick={() => setPadOpen(!padOpen)} aria-pressed={padOpen}><Hash size={17} />Pavé</button>}
            {B.park && <button onClick={parkBouton} disabled={!lines.length}><Pause size={17} />Attente</button>}
            <button className="tk-reprise" onClick={() => (lines.length ? setFlash("Termine ou mets le ticket en attente avant un retour client.") : (window.location.href = "/app/caisse/retour"))} title="Retour client (bon d'avoir)"><RotateCcw size={17} />Retour</button>
            {B.park && <button className="tk-reprise" onClick={() => setShowParked(true)} title="Reprise de tickets en attente"><Play size={17} />Reprise{parked.length ? ` (${parked.length})` : ""}</button>}
            <button onClick={() => removeLine(selected)} disabled={!sel}><Ban size={17} />Annuler ligne</button>
            {B.keypad && <button onClick={setQtyFromBuffer} disabled={!sel || !buffer}><X size={17} />Quantité</button>}
            {B.discounts && <button onClick={() => lineDiscount(selected)} disabled={!sel}><Percent size={17} />Remise ligne</button>}
            {B.discounts && MAJ && <button onClick={() => lineMajoration(selected)} disabled={!sel}><Plus size={17} />Majoration</button>}
            {B.discounts && <button onClick={askGlobalDiscount} disabled={!lines.length}><Percent size={17} />Remise ticket</button>}
            <button className="danger" onClick={askReset} disabled={!lines.length}><Trash2 size={17} />Vider</button>
          </div>
          {B.keypad && <div className="tk-keys">
            <div className="buffer">{buffer || <span className="muted">Quantité ou montant</span>}</div>
            {keypad.map((k) => (
              <button key={k} className={k === "C" ? "clear" : ""} onClick={() => setBuffer(k === "C" ? "" : buffer + k)}>{k === "C" ? <Delete size={20} /> : k}</button>
            ))}
          </div>}
          <div className="tk-side">
            {B.client && SALE.customerEntry && settings.modules.clients && (
              <div className={`tk-client ${customerId ? "on" : ""}`}>
                <UserRound size={17} />
                {(() => {
                  const cu = props.customers.find((c) => c.id === customerId);
                  return cu ? (
                    <>
                      <span className="tk-client-name">{cu.name}{cu.phone ? <small> {cu.phone}</small> : null}</span>
                      <button type="button" className="icon-btn" aria-label="Retirer le client du ticket" title="Retirer le client du ticket" onClick={() => setCustomerId("")}><X size={16} /></button>
                    </>
                  ) : <button type="button" className="tk-client-name tk-client-choix muted" title="Sélectionner un client" onClick={() => setSearchWin("client")}>Client de passage</button>;
                })()}
                <button type="button" className="icon-btn tk-client-plus" aria-label="Nouveau client" title="Créer un nouveau client" onClick={() => setClientWin({ href: "/app/clients/fiche", title: "Nouveau client" })}><UserPlus size={16} /></button>
              </div>
            )}
            {clientWin && (
              <FicheWindow
                win={clientWin}
                onClose={(changed, lastHref) => {
                  setClientWin(null);
                  if (!changed) return;
                  const id = new URLSearchParams(lastHref.split("?")[1] ?? "").get("id");
                  if (id) setCustomerId(id);
                  router.refresh();
                }}
              />
            )}
            {B.client && settings.modules.prestataire && (
              <select value={extra.prestataire ?? ""} onChange={(e) => setExtra({ ...extra, prestataire: e.target.value })}>
                <option value="">— Prestataire —</option>
                {props.staff.map((n) => <option key={n}>{n}</option>)}
              </select>
            )}
            {B.quickPay && <div className="tk-pay">
              {(layout.paiementsRapides?.length ? layout.paiementsRapides.filter((m) => MODES.includes(m)) : MODES.slice(0, 3)).map((m) => (
                <button key={m} onClick={() => quickPay(m)} disabled={!lines.length}>{payIcon(m, 18)}{libellePaiement(settings, m)}</button>
              ))}
              {MODES.length > 1 && <button type="button" className="tk-paymulti" onClick={() => ouvrirPaiement()} disabled={!lines.length} title="Régler avec plusieurs modes de paiement"><Layers size={18} />Paiement</button>}
            </div>}
            {rdvId && R && <p className="tk-rdv">Rendez-vous : {R.label}</p>}
            {tableMode && props.partInit && <div className="sep-banner">Part {props.partInit.k + 1} sur {props.partInit.n} · table {extra.table}<span className="spacer" style={{ flex: 1 }} /><button type="button" className="btn" onClick={() => router.push(`/app/caisse?table=${encodeURIComponent(extra.table)}`)}>Retour à la table</button></div>}
            {tableMode && !props.partInit && (
              <div className="tk-table">
                <button type="button" className="btn" disabled={tableBusy} onClick={() => envoyerTable("plan")}><Armchair size={17} /> Garder sur la table {extra.table}</button>
                <button type="button" className="btn" disabled={tableBusy || !lines.length} onClick={() => envoyerTable("addition")}><Printer size={17} /> Addition</button>
                {isResto && <button type="button" className="btn" disabled={tableBusy || !lines.length} onClick={async () => { setTableBusy(true); const r = await saveTableTicket({ table: extra.table, covers: T?.covers ?? null, lines: lines.map((l) => ({ productId: l.product.id, quantity: l.quantity, discountCents: l.discountCents, note: l.note, opts: l.opts, supp: l.supp, env: l.env, tenv: l.tenv, tl: l.tl, tg: l.tg, orig: l.orig })), discountCents: globalDiscount, customerId: customerId || null, extra }); setTableBusy(false); if (!r.ok) setError(r.error); else setSepWin(true); }}><Users size={17} /> Séparer</button>}
              </div>
            )}
            <button className="btn btn-primary btn-lg tk-go" disabled={!lines.length} onClick={() => ouvrirPaiement()}>
              Encaisser
            </button>
          </div>
        </div>
      </aside>

      {sepWin && <SeparerAddition table={extra.table} onClose={() => { setSepWin(false); router.refresh(); }} onPayer={(k) => router.push(`/app/caisse?table=${encodeURIComponent(extra.table)}&part=${k}`)} />}
      {menuLigne && (
        <div className="ligne-menu-fond" onMouseDown={() => setMenuLigne(null)} onContextMenu={(e) => { e.preventDefault(); setMenuLigne(null); }}>
          <div className="ligne-menu" role="menu" style={{ left: Math.min(menuLigne.x, window.innerWidth - 190), top: Math.min(menuLigne.y, window.innerHeight - 110) }} onMouseDown={(e) => e.stopPropagation()}>
            <button type="button" role="menuitem" disabled={!!lines.find((l) => l.key === menuLigne.key)?.serie} onClick={() => { dupliquerLigne(menuLigne.key); setMenuLigne(null); }}>Dupliquer la ligne</button>
            <button type="button" role="menuitem" className="danger" onClick={() => { removeLine(menuLigne.key); setMenuLigne(null); }}>Supprimer la ligne</button>
          </div>
        </div>
      )}
      {searchWin === "article" && (
        <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && setSearchWin(null)}>
          <div className="modal pos-search-win" role="dialog" aria-modal="true" aria-label="Recherche article">
            <div className="modal-head"><h2>Recherche article</h2><button className="icon-btn" onClick={() => setSearchWin(null)} aria-label="Fermer"><X size={22} /></button></div>
            <ArticleSearch rows={props.searchRows} conf={props.searchConf} mode="caisse" showStock={settings.modules.stock} autoFocus
              onPick={(r) => {
                const p = props.products.find((x) => x.id === r.id);
                if (!p) return;
                setSearchWin(null);
                choose(p);
              }} />
          </div>
        </div>
      )}
      {searchWin === "client" && (() => {
        const q = (k: string) => (cq[k] ?? "").trim().toLowerCase();
        const res = props.customers.filter((c) =>
          (!q("code") || (c.code ?? "").toLowerCase().includes(q("code"))) &&
          (!q("nom") || (c.last ?? c.name).toLowerCase().includes(q("nom"))) &&
          (!q("prenom") || (c.first ?? "").toLowerCase().includes(q("prenom"))) &&
          (!q("tel") || `${c.phone ?? ""} ${c.mobile ?? ""}`.replace(/\s/g, "").includes(q("tel").replace(/\s/g, ""))) &&
          (!q("email") || (c.email ?? "").toLowerCase().includes(q("email"))) &&
          (!q("carte") || (c.card ?? "").toLowerCase().includes(q("carte"))) &&
          (!q("ville") || (c.city ?? "").toLowerCase().includes(q("ville"))),
        );
        const f = (k: string, l: string, type = "text") => (
          <div className="field"><label htmlFor={`cq-${k}`}>{l}</label><input id={`cq-${k}`} type={type} value={cq[k] ?? ""} onChange={(e) => setCq({ ...cq, [k]: e.target.value })} autoFocus={k === "nom"} /></div>
        );
        return (
          <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && setSearchWin(null)}>
            <div className="modal pos-search-win" role="dialog" aria-modal="true" aria-label="Sélectionner un client">
              <div className="modal-head"><h2>Sélectionner un client</h2><button className="icon-btn" onClick={() => setSearchWin(null)} aria-label="Fermer"><X size={22} /></button></div>
              <div className="rs-grid">
                {f("code", "Code client")}{f("nom", "Nom")}{f("prenom", "Prénom")}{f("tel", "Téléphone", "tel")}{f("email", "E-mail")}{f("carte", "Carte de fidélité")}{f("ville", "Ville")}
              </div>
              <div className="rs-count">{res.length} client{res.length > 1 ? "s" : ""}{Object.values(cq).some(Boolean) && <button type="button" className="btn btn-sm" style={{ marginLeft: ".6rem" }} onClick={() => setCq({})}>Effacer</button>}</div>
              <div className="rs-table">
                <table className="list">
                  <thead><tr><th>Code</th><th>Client</th><th>Téléphone</th><th>Ville</th><th>Carte</th><th /></tr></thead>
                  <tbody>
                    {res.slice(0, 200).map((c) => (
                      <tr key={c.id} className="rs-pick" onClick={() => { setCustomerId(c.id); setSearchWin(null); setFlash(`Client : ${c.name}`); }}>
                        <td className="muted">{c.code ?? "—"}</td><td><b>{c.name}</b>{c.email ? <small className="muted"> · {c.email}</small> : null}</td>
                        <td>{c.phone ?? c.mobile ?? ""}</td><td>{c.city ?? ""}</td><td>{c.card ?? ""}</td>
                        <td className="num"><button type="button" className="btn btn-sm btn-primary">Choisir</button></td>
                      </tr>
                    ))}
                    {!res.length && <tr><td colSpan={6} className="muted">Aucun client ne correspond.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}
      {picker && (
        <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && setPicker(null)}>
          <div className="modal pos-picker" role="dialog" aria-modal="true" aria-label={`Choisir : ${picker.name}`}>
            <div className="modal-head">
              <h2>{picker.name}</h2>
              <button className="icon-btn" onClick={() => setPicker(null)} aria-label="Fermer"><X size={22} /></button>
            </div>
            <div className="pos-variants">
              {variantsOf(picker.id).map((v) => (
                <button key={v.id} className={`pos-variant ${v.stock !== null && v.stock <= 0 ? "out" : ""}`} onClick={() => { add(v); setPicker(null); }}>
                  <b>{(v.values ?? []).join(" · ")}</b>
                  <span>{euros(v.priceCents)}</span>
                  {v.stock !== null && settings.modules.stock && <small>Stock {v.stock}</small>}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {paying && (
        <div className="modal-bg">
          <div className="modal pay-multi" role="dialog" aria-modal="true" aria-label="Paiement">
            <div className="modal-head">
              <h2>Paiement</h2>
              <button className="icon-btn" onClick={() => { setPaying(false); setMontants({}); }} aria-label="Fermer"><X size={22} /></button>
            </div>
            <div className="pm-tot">
              <div><small>Total</small><b>{euros(total)}</b></div>
              {arrondi !== 0 && <div><small>Arrondi espèces</small><b>{libelleArrondi(arrondi)}</b></div>}
              {arrhesDue > 0 && <div><small>Arrhes versées</small><b>{euros(arrhesDue)}</b></div>}
              <div><small>Réglé</small><b>{euros(paid)}</b></div>
              <div className={`rest ${due ? "" : "zero"}`}><small>Reste à payer</small><b>{euros(due)}</b></div>
              <div className={change ? "rendu" : ""}><small>Rendu</small><b>{euros(change)}</b></div>
            </div>
            {pourboireActif && (
              <div className="pm-pourboire">
                <b>Pourboire</b>
                <input inputMode="decimal" aria-label="Pourboire" placeholder="0,00" value={pourboire} onChange={(e) => setPourboire(e.target.value)} />
                {[5, 10, 15].map((pc) => <button key={pc} type="button" className="btn" onClick={() => setPourboire((Math.round((total * pc) / 100) / 100).toFixed(2).replace(".", ","))}>{pc} %</button>)}
                <select aria-label="Mode du pourboire" value={pourboireMode} onChange={(e) => setPourboireMode(e.target.value === "especes" ? "especes" : "carte")}><option value="carte">Carte</option><option value="especes">Espèces</option></select>
                {pourboire && <button type="button" className="icon-btn" onClick={() => setPourboire("")} aria-label="Sans pourboire"><X size={16} /></button>}
              </div>
            )}
            <div className="pm-corps">
              <div className="pm-modes">
                {MODES.map((m) => (
                  <div key={m} className={`pm-mode${modeActif === m ? " actif" : ""}${parseEuros(montants[m]) > 0 ? " rempli" : ""}`} data-mode={m}>
                    <button type="button" className="pm-lib" onClick={() => (due > 0 ? resteSur(m) : setModeActif(m))}>{payIcon(m, 18)}{libellePaiement(settings, m)}</button>
                    <input inputMode="decimal" aria-label={`Montant ${libellePaiement(settings, m)}`} value={montants[m] ?? ""} placeholder="0,00"
                      onFocus={(e) => { if (due > 0 && !parseEuros(montants[m])) { resteSur(m); const el = e.currentTarget; window.setTimeout(() => el.select(), 0); } else setModeActif(m); }} onChange={(e) => { setRemplace(""); setMontants({ ...montants, [m]: e.target.value.replace(/[^0-9,.]/g, "") }); }} />
                    <button type="button" className="pm-reste" onClick={() => resteSur(m)} disabled={!due && !parseEuros(montants[m])}>Reste</button>
                    {parseEuros(montants[m]) > 0 && <button type="button" className="icon-btn pm-x" onClick={() => setMontants({ ...montants, [m]: "" })} aria-label="Retirer"><X size={16} /></button>}
                  </div>
                ))}
              </div>
              {parseEuros(montants.avoir) > 0 && (
                <div className="field pm-bon" style={{ margin: 0 }}>
                  <label htmlFor="pm-bon">N° du bon d&apos;avoir</label>
                  <input id="pm-bon" value={bonCode} onChange={(e) => setBonCode(e.target.value.toUpperCase())} placeholder="AV000001123" autoComplete="off" />
                </div>
              )}
              <div className="pm-pave">
                {["7", "8", "9", "4", "5", "6", "1", "2", "3", ",", "0", "⌫"].map((k) => (
                  <button key={k} type="button" className="btn" onClick={() => touche(k)} aria-label={k === "⌫" ? "Effacer" : k}>
                    {k === "⌫" ? <Delete size={20} /> : k}
                  </button>
                ))}
                <button type="button" className="btn pm-c" onClick={() => touche("C")}>C</button>
              </div>
            </div>
            {change > 0 && !payments.some((p) => p.method === RENDU) && <p className="error">Seul le mode « {libellePaiement(settings, RENDU)} » peut dépasser le total.</p>}
            {error && <p className="error">{error}</p>}
            <button className="btn btn-primary btn-lg pm-valider" disabled={due > 0 || pending || (change > 0 && (payments.find((p) => p.method === RENDU)?.amountCents ?? 0) < change)} onClick={() => validate()}>
              {pending ? "Enregistrement…" : "Valider la vente"}
            </button>
          </div>
        </div>
      )}

      {bonWin && (
        <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && (apresBon.current = null, setBonWin(null))}>
          <div className="modal">
            <div className="modal-head no-print">
              <h2>Bon cuisine{bonWin.tout ? " · tout réimprimer" : ""}</h2>
              <button className="icon-btn" onClick={() => { apresBon.current = null; setBonWin(null); }} aria-label="Fermer"><X size={22} /></button>
            </div>
            <div className="note-print bon-cuisine">
              {postesBon(bonWin.tout).map(([poste, items]) => (
                <div key={poste} className={`ticket bon-sec${bonMasque.includes(poste) ? " no-print" : ""}`}>
                  <h3>BON {poste.toUpperCase()}</h3>
                  <div className="c no-print"><small>→ {imprimantePoste(poste).nom}</small></div>
                  <div className="c">{now}{extra.table ? ` · Table ${extra.table}` : ""}{T?.covers ? ` · ${T.covers} couv.` : ""}{extra.service ? ` · ${extra.service}` : ""}<br />{nomVendeur}</div>
                  <hr />
                  {items.map(({ l, qte, segs }, k) => (
                    <div key={`${l.key}-${k}`} style={{ marginBottom: 6 }}>
                      <b>{l.product.type === "poids" ? `${qte} kg` : `${qte} ×`} {l.product.name}</b>
                      {segs.map((o) => <div key={o} className="bon-opt">{o}</div>)}
                      {l.note && (l.product.poste === "Bar" ? "Bar" : "Cuisine") === poste && <div className="bon-opt">» {l.note}</div>}
                    </div>
                  ))}
                </div>
              ))}
              {!postesBon(bonWin.tout).length && <p className="muted no-print">Aucune nouvelle ligne à envoyer.</p>}
            </div>
            <div className="grp-pied no-print">
              {!bonWin.tout && <button type="button" className="btn" onClick={() => setBonWin({ tout: true })}>Tout réimprimer</button>}
              <button type="button" className="btn" onClick={() => { const t = apresBon.current; apresBon.current = null; setBonWin(null); if (t) void envoyerTable(t, true); }}>{apresBon.current ? "Ranger sans bon" : "Fermer"}</button>
              <button type="button" className="btn primary" disabled={!postesBon(bonWin.tout).length} onClick={() => void imprimerBon()}>Imprimer le bon</button>
            </div>
          </div>
        </div>
      )}
      {grpWin && <GroupeFenetre key={grpWin.i} p={grpWin.p} i={grpWin.i} onOk={grpValider} onCancel={() => setGrpWin(null)} onBack={grpWin.i > 0 ? () => setGrpWin({ ...grpWin, i: grpWin.i - 1, sel: grpWin.sel.slice(0, -1) }) : undefined} />}
      {showNote && (
        <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && setShowNote(false)}>
          <div className="modal">
            <div className="modal-head no-print">
              <h2>{isResto ? "Note" : "Devis / note"}</h2>
              <button className="icon-btn" onClick={() => setShowNote(false)} aria-label="Fermer"><X size={22} /></button>
            </div>
            <div className="ticket note-print">
              <div className="c"><b>{props.shopName}</b><br />{now}{extra.table ? ` · Table ${extra.table}` : ""}</div>
              <hr />
              <table><tbody>
                {lines.map((l) => (
                  <tr key={l.key}><td>{l.product.type === "poids" ? `${l.quantity} kg` : `${l.quantity} ×`} {l.product.name}</td><td style={{ textAlign: "right" }}>{euros(lineNet(l))}</td></tr>
                ))}
              </tbody></table>
              <hr />
              <div style={{ display: "flex", justifyContent: "space-between" }}><b>TOTAL TTC</b><b>{euros(total)}</b></div>
              <hr />
              <div className="c">Note provisoire — ce document n&apos;est pas un ticket de caisse</div>
            </div>
            {!isResto && props.peutDevis && (
              <select className="no-print" aria-label="Modèle d'édition" value={modeleNote} onChange={(e) => setModeleNote(e.target.value as "note" | "devis")} style={{ width: "100%", marginTop: ".6rem" }}>
                <option value="note">Modèle note (ticket)</option>
                <option value="devis">Modèle devis A4</option>
              </select>
            )}
            {!isResto && props.peutDevis && modeleNote === "devis"
              ? <button className="btn btn-primary btn-lg no-print" style={{ width: "100%", marginTop: ".6rem" }} onClick={devisA4} disabled={devisBusy}><Printer size={18} /> Établir le devis A4</button>
              : <button className="btn btn-primary btn-lg no-print" style={{ width: "100%", marginTop: ".6rem" }} onClick={() => window.print()}><Printer size={18} /> Imprimer</button>}
          </div>
        </div>
      )}

      {devisId && props.devisInit?.ecarts?.length ? <div className="pos-resa-bandeau pos-devis-ecarts" role="status">Prix du devis différents du tarif du jour (le ticket suit le tarif du jour) : {props.devisInit.ecarts.join(" ; ")}</div> : null}
      {resa && lines.length > 0 && (
        <div className="pos-resa-bandeau" role="status">Retrait de la réservation <b>{resaRef(resa.number)}</b>{resa.arrhesCents > 0 ? <> · arrhes versées <b>{euros(resa.arrhesCents)}</b> à déduire</> : null}</div>
      )}

      {resaWin && (
        <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && setResaWin("")}>
          <div className="modal resa-win" role="dialog" aria-modal="true" aria-label="Réservation client">
            <div className="modal-head no-print">
              <h2>RÉSERVATION CLIENT</h2>
              <button className="icon-btn" onClick={() => setResaWin("")} aria-label="Fermer"><X size={22} /></button>
            </div>
            {resaWin !== "recu" && (
              <div className="resa-onglets no-print">
                <button type="button" className={resaWin === "nouvelle" ? "on" : ""} onClick={() => setResaWin("nouvelle")} disabled={!lines.length || !!resa}>Réserver ce ticket</button>
                <button type="button" className={resaWin === "liste" ? "on" : ""} onClick={() => { setResaWin("liste"); chargerReservations(); }}>En cours ({resaListe.length})</button>
              </div>
            )}
            {resaWin === "nouvelle" && (
              <div>
                <p className="resa-res"><b>{props.customers.find((c) => c.id === customerId)?.name ?? "Aucun client"}</b> · {itemCount} article{itemCount > 1 ? "s" : ""} · <b>{euros(total)}</b></p>
                <div className="resa-champs">
                  <div className="field"><label htmlFor="resa_date">Retrait avant le</label><input id="resa_date" type="date" min={jourPlus(0)} value={resaForm.retrait} onChange={(e) => setResaForm({ ...resaForm, retrait: e.target.value })} /></div>
                  <div className="field"><label htmlFor="resa_arrhes">Arrhes versées (€)</label><input id="resa_arrhes" inputMode="decimal" placeholder="0,00" value={resaForm.arrhes} onChange={(e) => setResaForm({ ...resaForm, arrhes: e.target.value.replace(/[^0-9,.]/g, "") })} /></div>
                  <div className="field"><label htmlFor="resa_reg">Règlement des arrhes</label>
                    <select id="resa_reg" value={resaForm.reglement} onChange={(e) => setResaForm({ ...resaForm, reglement: e.target.value })} disabled={!parseEuros(resaForm.arrhes)}>
                      {MODES.filter((m) => m !== "avoir").map((m) => <option key={m} value={m}>{libellePaiement(settings, m)}</option>)}
                    </select>
                  </div>
                  <div className="field resa-note"><label htmlFor="resa_note">Note</label><input id="resa_note" maxLength={200} value={resaForm.note} onChange={(e) => setResaForm({ ...resaForm, note: e.target.value })} /></div>
                </div>
                {resaForm.err && <p className="error">{resaForm.err}</p>}
                <div className="row"><button className="btn btn-primary" onClick={validerReservation} disabled={resaBusy}>{resaBusy ? "Enregistrement…" : "Enregistrer la réservation"}</button><button className="btn" onClick={() => setResaWin("")}>Fermer</button></div>
              </div>
            )}
            {resaWin === "liste" && (
              <div>
                {resaForm.err && <p className="error">{resaForm.err}</p>}
                {resaListe.length === 0 ? <p className="muted">Aucune réservation en cours.</p> : (
                  <div className="resa-liste"><table><thead><tr><th>N°</th><th>Client</th><th>Retrait</th><th className="num">Total</th><th className="num">Arrhes</th><th></th></tr></thead><tbody>
                    {resaListe.map((r) => {
                      const expiree = r.status === "expiree";
                      return (
                        <tr key={r.id} className={expiree ? "resa-exp" : ""}>
                          <td>{resaRef(r.number)}</td><td>{r.customerName}</td>
                          <td>{dateFr(r.retraitLe)}{expiree ? " · expirée" : r.retraitLe === jourPlus(0) ? " · aujourd'hui" : ""}</td>
                          <td className="num">{euros(r.totalCents)}</td><td className="num">{r.arrhesCents ? euros(r.arrhesCents) : "—"}</td>
                          <td className="resa-act">
                            {resaAnnul === r.id ? (
                              <>
                                {r.arrhesCents > 0 && !r.arrhesSort ? <>
                                  <button className="btn btn-sm" disabled={resaBusy} onClick={() => annulerResa(r.id, "rembourser")}>Rembourser les arrhes</button>
                                  <button className="btn btn-sm" disabled={resaBusy} onClick={() => annulerResa(r.id, "garder")}>Les conserver</button>
                                </> : <button className="btn btn-sm" disabled={resaBusy} onClick={() => annulerResa(r.id, "garder")}>Confirmer</button>}
                                <button className="btn btn-sm" onClick={() => setResaAnnul("")}>Retour</button>
                              </>
                            ) : (
                              <>
                                {!expiree && <button className="btn btn-sm btn-primary" disabled={lines.length > 0} title={lines.length ? "Vide d'abord le ticket en cours" : "Charger la réservation pour le retrait"} onClick={() => router.push(`/app/caisse?resa=${r.id}`)}>Retirer</button>}
                                <button className="btn btn-sm" onClick={() => setResaAnnul(r.id)}>{expiree ? "Régler les arrhes" : "Annuler"}</button>
                              </>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody></table></div>
                )}
              </div>
            )}
            {resaWin === "recu" && resaRecu && (
              <div>
                <div className="ticket note-print">
                  <div className="c"><b>{props.shopName}</b><br />{now}</div>
                  <hr />
                  <div className="c"><b>RÉSERVATION {resaRef(resaRecu.number)}</b></div>
                  <div>Client : {resaRecu.client}</div>
                  <div>Retrait avant le {dateFr(resaRecu.retrait)}</div>
                  <hr />
                  <table><tbody>{resaRecu.lignes.map((l, i) => <tr key={i}><td>{l.qty} × {l.nom}</td><td style={{ textAlign: "right" }}>{euros(l.net)}</td></tr>)}</tbody></table>
                  <hr />
                  <div style={{ display: "flex", justifyContent: "space-between" }}><b>TOTAL TTC</b><b>{euros(resaRecu.total)}</b></div>
                  {resaRecu.arrhes > 0 && <>
                    <div style={{ display: "flex", justifyContent: "space-between" }}><span>Arrhes versées ({resaRecu.reglement})</span><span>{euros(resaRecu.arrhes)}</span></div>
                    <div style={{ display: "flex", justifyContent: "space-between" }}><b>Reste à payer au retrait</b><b>{euros(resaRecu.total - resaRecu.arrhes)}</b></div>
                  </>}
                  <hr />
                  <div className="c">Reçu de réservation — ce document n&apos;est pas un ticket de caisse</div>
                </div>
                <div className="row no-print" style={{ marginTop: ".6rem" }}><button className="btn btn-primary" onClick={() => window.print()}><Printer size={18} /> Imprimer le reçu</button><button className="btn" onClick={() => setResaWin("")}>Fermer</button></div>
              </div>
            )}
          </div>
        </div>
      )}

      {accordDem && (
        <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && setAccordDem(null)}>
          <div className="modal" style={{ maxWidth: 380 }}>
            <div className="row">
              <h2>Accord de remise</h2>
              <span className="spacer" />
              <button className="icon-btn" onClick={() => setAccordDem(null)} aria-label="Fermer"><X size={22} /></button>
            </div>
            <p className="muted">{Math.round(accordDem.pct * 10) / 10} % : accord {accordDem.niveau === "gerant" ? "d'un gérant" : "d'un responsable"}</p>
            <div className="field"><label htmlFor="acc-email">E-mail</label><input id="acc-email" autoFocus value={accordForm.email} onChange={(e) => setAccordForm((f) => ({ ...f, email: e.target.value }))} /></div>
            <div className="field"><label htmlFor="acc-pw">Mot de passe</label><input id="acc-pw" type="password" value={accordForm.password} onChange={(e) => setAccordForm((f) => ({ ...f, password: e.target.value }))} onKeyDown={(e) => e.key === "Enter" && validerAccord()} /></div>
            {accordErr && <p className="error">{accordErr}</p>}
            <div className="row"><button className="btn btn-primary" onClick={validerAccord} disabled={pending}>Valider</button><button className="btn" onClick={() => setAccordDem(null)}>Annuler</button></div>
          </div>
        </div>
      )}

      {showParked && (
        <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && setShowParked(false)}>
          <div className="modal" style={{ width: "min(680px, 94vw)", maxWidth: "none" }}>
            <div className="modal-head">
              <h2>Tickets en attente</h2>
              <button className="icon-btn" onClick={() => setShowParked(false)} aria-label="Fermer"><X size={22} /></button>
            </div>
            {(reglage<boolean>(PREFS, "attenteIdentifiant") || !!rechAttente) && parked.length > 0 && <div className="field"><label htmlFor="att-rech">Rechercher (heure, table, client)</label><input id="att-rech" value={rechAttente} onChange={(e) => setRechAttente(e.target.value)} autoFocus /></div>}
            {!parked.length && <p className="muted">Aucun ticket en attente.</p>}
            <div className="pay-list att-liste">
              {parked.map((t, i) => ({ t, i })).filter(({ t }) => !rechAttente.trim() || `${t.at} ${t.extra.table ?? ""} ${props.customers.find((c) => c.id === t.customerId)?.name ?? ""}`.toLowerCase().includes(rechAttente.trim().toLowerCase())).map(({ t, i }) => {
                const tot = t.lines.reduce((s, l) => s + Math.round(l.product.priceCents * l.quantity) - l.discountCents, 0) - t.globalDiscount;
                return (
                  <div key={i} className="row">
                    <span>{t.at}{t.extra.table ? ` · Table ${t.extra.table}` : ""} · {t.lines.length} ligne(s)</span>
                    <span className="spacer" />
                    <b>{euros(Math.max(0, tot))}</b>
                    <button className="btn" onClick={() => bonProvisoire(t)} title="Bon provisoire : non validé, sans numéro">Bon provisoire</button>
                    <button className="btn" onClick={() => resume(i)}><Play size={16} /> Reprendre</button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {done && (
        <div className="modal-bg">
          <div className="modal" style={{ textAlign: "center" }}>
            <div className="done-ico"><CheckCircle2 size={40} /></div>
            <h2 style={{ marginTop: 0 }}>Vente N° {done.ref ?? done.number} enregistrée</h2>
            {done.change > 0 && <p className="ok" style={{ fontSize: "1.3rem" }}>Rendu monnaie : <b>{euros(done.change)}</b></p>}
            <div className="row" style={{ justifyContent: "center", marginTop: "1rem" }}>
              {(done.id || done.local) && <button className="btn" onClick={() => (done.local ? setApercuLocal(done.local) : setApercu({ id: done.id, number: done.number }))}><Eye size={18} /> Aperçu</button>}
              {(done.id || done.local) && PREFS.printEnabled && <button className="btn" onClick={() => (done.local ? imprimerTicket("", IMP, { local: { lignes: done.local.lignes, navigateur: () => (setApercuLocal(done.local!), undefined) } }).then((m) => m && setFlash(m)) : PREFS.apercu === "auto" ? setApercu({ id: done.id, number: done.number }) : imprimerTicket(done.id, IMP).then((m) => m && setFlash(m)))}><Printer size={18} /> Imprimer</button>}
              <button className="btn btn-primary" onClick={() => setDone(null)}>Nouvelle vente</button>
            </div>
          </div>
        </div>
      )}
      {apercu && <TicketPreview facture={props.peutFacture || factureDevis} modeleInitial={factureDevis || reglage<string>(PREFS, "editionDefaut") === "facture" ? "facture" : "ticket"} id={apercu.id} number={apercu.number} imp={IMP} onClose={() => { setFactureDevis(false); setApercu(null); }} />}
      {apercuLocal && <TicketPreview id="" number={apercuLocal.data.numero} local={apercuLocal} imp={IMP} onClose={() => setApercuLocal(null)} />}
    </div>
  );
}

type Logo = { url: string; opacity: number; size: "s" | "m" | "l"; position: "center" | "top" | "bottom"; where: "ticket" | "articles" | "both" };
/** Logo de l'entreprise en filigrane derrière la zone des articles (ne gêne pas les clics). */
function Watermark({ logo }: { logo: Logo }) {
  return (
    <div className={`pos-watermark pos-${logo.position}`} aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={logo.url} alt="" className={`size-${logo.size}`} style={{ opacity: logo.opacity / 100 }} />
    </div>
  );
}

function GroupeFenetre({ p, i, onOk, onCancel, onBack }: { p: { name: string; groupes?: GroupeOptions[] }; i: number; onOk: (c: string[]) => void; onCancel: () => void; onBack?: () => void }) {
  const gs = p.groupes ?? [];
  const g = gs[i];
  const [sel, setSel] = useState<string[]>([]);
  if (!g) return null;
  const bascule = (c: string) => {
    if (g.max === 1) { onOk([c]); return; }
    setSel((x) => (x.includes(c) ? x.filter((y) => y !== c) : x.length < g.max ? [...x, c] : x));
  };
  return (
    <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="modal grp-fen">
        <div className="modal-head"><h2>{p.name} · {g.nom} <small>({i + 1}/{gs.length}{g.max > 1 || g.min === 0 ? ` · ${libelleNb(g)}` : ""})</small></h2><button className="icon-btn" onClick={onCancel} aria-label="Fermer"><X size={22} /></button></div>
        <div className="grp-choix">
          {g.choix.map((c) => <button key={c.nom} type="button" className={`grp-c ${sel.includes(c.nom) ? "on" : ""}`} disabled={g.max > 1 && !sel.includes(c.nom) && sel.length >= g.max} onClick={() => bascule(c.nom)}>{c.nom}{c.supp ? <small>+{euros(c.supp)}</small> : null}</button>)}
        </div>
        <div className="grp-pied">
          {onBack && <button type="button" className="btn" onClick={onBack}>Précédent</button>}
          {g.min === 0 && <button type="button" className="btn" onClick={() => onOk([])}>Sans</button>}
          {g.max > 1 && <button type="button" className="btn primary" disabled={sel.length < g.min} onClick={() => onOk(sel)}>Valider{sel.length ? ` (${sel.length})` : ""}</button>}
        </div>
      </div>
    </div>
  );
}
