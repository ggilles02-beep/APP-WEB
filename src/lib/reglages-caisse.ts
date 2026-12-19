import type { CaissePrefs } from "./metiers";

/**
 * Réglages de la fiche caisse décrits par un catalogue (GYL 15 déc.) : un bloc = un cadre serré de l'onglet.
 * Chaque champ porte son libellé, son type, sa valeur par défaut et dit s'il agit déjà sur la caisse (`reel`) ou s'il est seulement enregistré.
 */
export type Champ = {
  cle: string;
  label: string;
  type: "bool" | "select" | "text" | "number";
  options?: { v: string; l: string }[];
  def?: boolean | string | number;
  /** Case dont ce champ dépend : grisé tant qu'elle n'est pas cochée. */
  dep?: string;
  /** Vrai quand le réglage agit déjà sur la caisse ; faux = enregistré seulement. */
  reel?: boolean;
  max?: number;
  /** Pour une liste de modèles : famille de modèles proposés (voir modelesPour). */
  modeles?: string;
};
export type Bloc = { id: string; onglet: string; colonne: 0 | 1; titre: string; champs: Champ[] };

export const BLOCS: Bloc[] = [
  { id: "execution", onglet: "preferences", colonne: 0, titre: "Condition d'exécution", champs: [
    { cle: "monoSession", label: "Mono-session", type: "bool", def: true },
    { cle: "gestionLiee", label: "Gestion liée à l'encaissement", type: "bool", def: true },
  ] },
  { id: "livrer", onglet: "preferences", colonne: 0, titre: "Vente à livrer", champs: [
    { cle: "livrerClient", label: "Client obligatoire", type: "bool", def: true, reel: true },
    { cle: "livrerAdresse", label: "Enregistrer l'adresse si vente à livrer", type: "bool", def: true, reel: true },
  ] },
  { id: "attente", onglet: "preferences", colonne: 1, titre: "Ticket en attente", champs: [
    { cle: "attenteActive", label: "Ticket en attente", type: "bool", def: true, reel: true },
    { cle: "attenteAuto", label: "Mise en attente automatique", type: "bool", def: false, dep: "attenteActive", reel: true },
    { cle: "attenteImprime", label: "Impression du bon provisoire à la mise en attente", type: "bool", def: false, dep: "attenteActive", reel: true },
    { cle: "attenteIdentifiant", label: "Recherche avec l'identifiant", type: "bool", def: false, dep: "attenteActive", reel: true },
    { cle: "attenteSansConfirmation", label: "Mise en attente sans confirmation", type: "bool", def: false, dep: "attenteActive", reel: true },
    { cle: "attenteClient", label: "Proposer les tickets du client", type: "bool", def: false, dep: "attenteActive", reel: true },
    { cle: "attenteJours", label: "Jours d'historique", type: "number", def: 0, max: 365, dep: "attenteActive", reel: true },
  ] },
  { id: "ouvfer", onglet: "journee", colonne: 0, titre: "Ouverture et fermeture de journée", champs: [
    { cle: "exceptionTaxation", label: "Exception de taxation", type: "bool", def: false },
    { cle: "gestionEvenements", label: "Gestion des évènements", type: "bool", def: true },
    { cle: "saisieTemps", label: "Saisie des temps", type: "bool", def: false },
    { cle: "razChrono", label: "Chrono réf. interne", type: "select", def: "systematique", options: [{ v: "systematique", l: "Systématique" }, { v: "jamais", l: "Jamais" }, { v: "demande", l: "À la demande" }] },
    { cle: "remiseBanque", label: "Remise en banque", type: "bool", def: false },
    { cle: "deconnexionFin", label: "Déconnexion en fin de journée", type: "bool", def: false, reel: true },
    { cle: "detailJournal", label: "Détail de la pièce au journal", type: "bool", def: false, reel: true },
  ] },
  { id: "alertes", onglet: "journee", colonne: 1, titre: "Alertes", champs: [
    { cle: "alCaissesOuvertes", label: "Caisses ouvertes", type: "bool", def: true, reel: true },
    { cle: "alAnnonces", label: "Annonces non validées", type: "bool", def: true, reel: true },
    { cle: "alDemandeTransfert", label: "Demande de transfert", type: "bool", def: false, reel: true },
    { cle: "alChequesDiffres", label: "Chèques différés", type: "bool", def: false },
    { cle: "alPropTransfert", label: "Proposition de transfert", type: "bool", def: false },
    { cle: "alPropCommande", label: "Proposition de commande", type: "bool", def: false },
    { cle: "alPropAchat", label: "Proposition d'achat", type: "bool", def: false },
    { cle: "alInventaire", label: "Inventaire", type: "bool", def: false, reel: true },
    { cle: "alEcartsPrix", label: "Écarts de prix de ventes hors connexion", type: "bool", def: true, reel: true },
  ] },
  { id: "controle", onglet: "journee", colonne: 1, titre: "Contrôle caisse", champs: [
    { cle: "controleCaisse", label: "Contrôle de la caisse", type: "bool", def: true, reel: true },
    { cle: "controleSur", label: "Sur les modes", type: "text", def: "", dep: "controleCaisse" },
    { cle: "controleOpEcart", label: "Opération d'écart", type: "text", def: "ECART", dep: "controleCaisse" },
    { cle: "aveugle", label: "Saisie en aveugle", type: "bool", def: false, dep: "controleCaisse", reel: true },
    { cle: "enveloppe", label: "N° d'enveloppe", type: "bool", def: false, dep: "controleCaisse", reel: true },
    { cle: "piecesBillets", label: "Saisie des pièces et billets", type: "bool", def: true, dep: "controleCaisse", reel: true },
    { cle: "tiroirAuto", label: "Ouverture auto du tiroir", type: "bool", def: true, dep: "controleCaisse" },
    { cle: "motiverEcarts", label: "Motiver les écarts", type: "bool", def: false, dep: "controleCaisse", reel: true },
  ] },
  { id: "clotures", onglet: "impression", colonne: 0, titre: "Modèles des clôtures", champs: [
    { cle: "ticketX", label: "Ticket X", type: "select", def: "", modeles: "standard" },
    { cle: "ticketZ", label: "Ticket Z", type: "select", def: "", modeles: "standard" },
    { cle: "detailOps", label: "Impression détail opérations caisse", type: "bool", def: true , reel: true },
    { cle: "detailPrest", label: "Impression détail des prestations", type: "bool", def: true },
    { cle: "detailTaxes", label: "Impression détail des taxes", type: "bool", def: false , reel: true },
  ] },
  { id: "reglements", onglet: "impression", colonne: 0, titre: "Liste des règlements", champs: [
    { cle: "modeleReglements", label: "Modèle", type: "select", def: "", modeles: "standard" },
    { cle: "detailReglementsDate", label: "Détail des règlements par date", type: "bool", def: true },
  ] },
  { id: "stats", onglet: "impression", colonne: 1, titre: "Modèles des statistiques", champs: [
    { cle: "modBrb", label: "Remise en banque", type: "select", def: "", modeles: "standard" },
    { cle: "modVendeur", label: "Vendeur", type: "select", def: "", modeles: "standard" },
    { cle: "modArticles", label: "Articles", type: "select", def: "", modeles: "standard" },
    { cle: "modFonds", label: "Fonds de caisse", type: "select", def: "", modeles: "standard" },
    { cle: "modFamille", label: "Stat. famille", type: "select", def: "", modeles: "standard" },
    { cle: "modRemises", label: "Stat. remises", type: "select", def: "", modeles: "standard" },
    { cle: "modFlash", label: "Situation Flash", type: "select", def: "", modeles: "standard" },
  ] },
  { id: "afficheur", onglet: "miseenforme", colonne: 0, titre: "Afficheur", champs: [
    { cle: "afficheurClient", label: "Afficheur client", type: "bool", def: true },
    { cle: "afficheurInverse", label: "Afficheur inversé", type: "bool", def: false, dep: "afficheurClient" },
    { cle: "messageDefilant", label: "Message déroulant", type: "bool", def: true, dep: "afficheurClient" },
    { cle: "afficheurLcd", label: "Afficheur avec look LCD", type: "bool", def: true, dep: "afficheurClient" },
    { cle: "afficheurMessage", label: "Message d'accueil", type: "text", def: "Bonjour, bienvenue", max: 40, dep: "afficheurClient" },
    { cle: "paveTactile", label: "Pavé tactile", type: "bool", def: true },
    { cle: "barreOutils", label: "Barre d'outils", type: "bool", def: true },
  ] },
  { id: "logos", onglet: "miseenforme", colonne: 0, titre: "Logo", champs: [
    { cle: "logoEcran", label: "Logo de la boutique à l'écran de caisse", type: "bool", def: true, reel: true },
  ] },
  { id: "entetepied", onglet: "miseenforme", colonne: 1, titre: "En-tête et pied", champs: [
    { cle: "affRefInterne", label: "Affichage de la référence interne", type: "bool", def: true },
    { cle: "affHeure", label: "Affichage de l'heure", type: "bool", def: true, reel: true },
    { cle: "affTaxes", label: "Affichage du montant des taxes", type: "bool", def: true, reel: true },
  ] },
  { id: "infoligne", onglet: "miseenforme", colonne: 1, titre: "Informations sur la ligne", champs: [
    { cle: "ligneArticle", label: "Article", type: "select", def: "libelle", reel: true, options: [{ v: "libelle", l: "Libellé" }, { v: "reference", l: "Référence" }, { v: "libelle_reference", l: "Libellé et référence" }] },
    { cle: "lignePhoto", label: "Affichage de la photo", type: "bool", def: true },
    { cle: "ligneArticleDim", label: "Article dimensionné", type: "select", def: "libelle", reel: true, options: [{ v: "libelle", l: "Libellé" }, { v: "reference", l: "Référence" }, { v: "libelle_reference", l: "Libellé et référence" }] },
    { cle: "lignePhotoDim", label: "Photo de l'article dimensionné", type: "bool", def: false },
  ] },
  { id: "bons", onglet: "impression", colonne: 0, titre: "Modèles des bons", champs: [
    { cle: "bonTransfert", label: "Transfert", type: "select", def: "", modeles: "doc:transfert" },
    { cle: "bonAchat", label: "Bon d'achat", type: "select", def: "", modeles: "ticket" },
    { cle: "bonCommande", label: "Commande", type: "select", def: "", modeles: "doc:achat_commande" },
    { cle: "bonAvoir", label: "Avoir", type: "select", def: "", modeles: "ticket" },
    { cle: "bonReception", label: "Réception", type: "select", def: "", modeles: "doc:reception" },
    { cle: "bonArrhes", label: "Arrhes", type: "select", def: "", modeles: "ticket" },
    { cle: "bonMvt", label: "Mvt except.", type: "select", def: "", modeles: "ticket" },
    { cle: "bonFidelite", label: "Bon fidélité", type: "select", def: "", modeles: "ticket" },
    { cle: "bonCheque", label: "Chèque", type: "select", def: "", modeles: "standard" },
    { cle: "bonEchange", label: "Bon d'échange", type: "select", def: "", modeles: "aucun" },
    { cle: "impressionCheques", label: "Impression des chèques", type: "bool", def: false },
    { cle: "codeBarresBon", label: "Impression code à barres du n° de bon", type: "bool", def: true },
    { cle: "nbExemplaires", label: "Exemplaires", type: "number", def: 1, max: 9 },
  ] },
  { id: "tkt", onglet: "ticket", colonne: 0, titre: "Ticket de caisse", champs: [
    { cle: "ticketFormat", label: "Format", type: "select", def: "ticket", options: [{ v: "ticket", l: "Ticket" }, { v: "a5", l: "A5" }, { v: "a4", l: "A4" }] },
    { cle: "ticketAutorises", label: "Modèles autorisés", type: "text", def: "", reel: true },
    { cle: "ticketDuplicata", label: "Duplicata dernier ticket uniquement", type: "bool", def: false, reel: true },
    { cle: "editionDefaut", label: "Modèle proposé après encaissement", type: "select", def: "ticket", options: [{ v: "ticket", l: "Ticket" }, { v: "facture", l: "Facture A4" }], reel: true },
  ] },
  { id: "facture", onglet: "ticket", colonne: 0, titre: "Facture", champs: [
    { cle: "factFormat", label: "Format", type: "select", def: "etat", options: [{ v: "etat", l: "État" }, { v: "a4", l: "A4" }, { v: "ticket", l: "Ticket" }], reel: true },
    { cle: "factModele", label: "Modèle", type: "select", def: "", modeles: "doc:facture", reel: true },
    { cle: "factExemplaires", label: "Exemplaires", type: "number", def: 1, max: 9, reel: true },
    { cle: "factAutorises", label: "Modèles autorisés", type: "text", def: "" },
    { cle: "factChoixModele", label: "Choix du modèle de facture", type: "bool", def: false },
  ] },
  { id: "devis", onglet: "ticket", colonne: 0, titre: "Devis", champs: [
    { cle: "devFormat", label: "Format", type: "select", def: "a4", reel: true, options: [{ v: "a4", l: "A4" }, { v: "ticket", l: "Note (ticket)" }] },
    { cle: "devModele", label: "Modèle", type: "select", def: "", modeles: "doc:devis", reel: true },
    { cle: "devValidite", label: "Validité (jours)", type: "number", def: 30, max: 365, reel: true },
  ] },
  { id: "optpres", onglet: "ticket", colonne: 1, titre: "Options de présentation", champs: [
    { cle: "optCodeBarresRef", label: "Code-barres référence interne", type: "bool", def: true },
    { cle: "optCodeClient", label: "Impression du code client", type: "bool", def: true, reel: true },
    { cle: "optAdresseClient", label: "Impression de l'adresse du client", type: "bool", def: true, reel: true },
    { cle: "optDetailRemises", label: "Impression du détail des remises", type: "bool", def: true, reel: true },
    { cle: "optCodeArticle", label: "Impression du code article", type: "bool", def: true, reel: true },
    { cle: "optCodeBarresArticle", label: "Impression du code-barres article", type: "bool", def: false, reel: true },
    { cle: "optLibelle", label: "Libellé article", type: "select", def: "libelle", options: [{ v: "libelle", l: "Libellé article" }, { v: "court", l: "Libellé court" }], reel: true },
  ] },
  { id: "langue", onglet: "ticket", colonne: 1, titre: "Langue d'impression", champs: [
    { cle: "forceLangue", label: "Forcer la langue d'impression", type: "bool", def: false },
    { cle: "langue", label: "Langue", type: "select", def: "fr", dep: "forceLangue", options: [{ v: "fr", l: "Français" }, { v: "en", l: "Anglais" }, { v: "es", l: "Espagnol" }] },
  ] },
  { id: "msgjour", onglet: "ticket", colonne: 1, titre: "Message du jour", champs: [
    { cle: "msgL1", label: "Ligne 1", type: "text", def: "", reel: true },
    { cle: "msgL2", label: "Ligne 2", type: "text", def: "", reel: true },
    { cle: "msgL3", label: "Ligne 3", type: "text", def: "", reel: true },
  ] },
  { id: "remises", onglet: "gestion", colonne: 0, titre: "Gestion des remises", champs: [
    { cle: "saisieRemises", label: "Saisie des remises", type: "bool", def: true, reel: true },
    { cle: "affichageRemises", label: "Affichage des remises", type: "bool", def: true, reel: true },
    { cle: "majoration", label: "Majoration de prix", type: "bool", def: false, reel: true },
    { cle: "remisePied", label: "Activation de la remise pied", type: "bool", def: true, reel: true },
    { cle: "remisePiedSurRemisees", label: "Remise pied sur lignes remisées", type: "bool", def: true, dep: "remisePied", reel: true },
    { cle: "arrondiActif", label: "Arrondi des espèces", type: "bool", def: false, reel: true },
    { cle: "arrondi", label: "Arrondi au plus proche de", type: "select", def: "5", reel: true, dep: "arrondiActif", options: [{ v: "aucun", l: "Aucun" }, { v: "5", l: "Aux 5 centimes" }, { v: "10", l: "Aux 10 centimes" }, { v: "100", l: "À l'euro" }] },
    { cle: "arrondiRemise", label: "Arrondir le montant remisé", type: "bool", def: false, reel: true, dep: "arrondiActif" },
    { cle: "puGrille", label: "PU de la grille", type: "select", def: "brut", reel: true, options: [{ v: "brut", l: "Prix brut" }, { v: "net", l: "Prix net" }] },
  ] },
  { id: "demarque", onglet: "gestion", colonne: 1, titre: "Motifs de démarque", champs: [
    { cle: "saisieDemarque", label: "Saisie de la démarque", type: "bool", def: false, reel: true },
    { cle: "motifsAutorises", label: "Motifs autorisés", type: "text", def: "", dep: "saisieDemarque", reel: true },
    { cle: "demarqueObligatoire", label: "Démarque obligatoire", type: "bool", def: false, dep: "saisieDemarque", reel: true },
    { cle: "conserverMotif", label: "Conserver le motif des lignes", type: "bool", def: false, dep: "saisieDemarque", reel: true },
  ] },
  { id: "seuils", onglet: "gestion", colonne: 1, titre: "% maximum autorisés", champs: [
    { cle: "seuil1", label: "Seuil n°1", type: "number", def: 100, max: 100, reel: true },
    { cle: "seuil2", label: "Seuil n°2", type: "number", def: 0, max: 100, dep: "seuil1", reel: true },
    { cle: "seuil3", label: "Seuil n°3", type: "number", def: 0, max: 100, dep: "seuil2", reel: true },
  ] },
];

type Valeur = boolean | string | number;
export const champsDe = (onglet: string) => BLOCS.filter((b) => b.onglet === onglet).flatMap((b) => b.champs);

/** Valeur d'un réglage de la fiche caisse : celle enregistrée, sinon la valeur par défaut du catalogue. */
export function reglage<T extends Valeur = Valeur>(prefs: Pick<CaissePrefs, "reglages"> | undefined | null, cle: string): T {
  const stockee = prefs?.reglages?.[cle];
  if (stockee !== undefined) return stockee as T;
  const champ = BLOCS.flatMap((b) => b.champs).find((c) => c.cle === cle);
  return (champ?.def ?? false) as T;
}

/** Lit le formulaire d'un onglet et rend les réglages à enregistrer (clés du catalogue de cet onglet seulement). */
export function lireReglages(onglet: string, f: FormData, avant: Record<string, Valeur> | undefined): Record<string, Valeur> | undefined {
  if (!f.has(`rg_present_${onglet}`)) return avant;
  const out: Record<string, Valeur> = { ...(avant ?? {}) };
  for (const c of champsDe(onglet)) {
    const brut = f.get(`rg_${c.cle}`);
    if (c.type === "bool") out[c.cle] = brut !== null;
    else if (c.type === "number") out[c.cle] = Math.max(0, Math.min(c.max ?? 9999, Math.round(Number(String(brut ?? "").replace(",", ".")) || 0)));
    else if (c.type === "select") { const v = String(brut ?? ""); if (c.modeles) { out[c.cle] = v.slice(0, 80); continue; } out[c.cle] = c.options?.some((o) => o.v === v) ? v : String(c.def ?? ""); }
    else out[c.cle] = String(brut ?? "").trim().slice(0, 200);
  }
  return out;
}
