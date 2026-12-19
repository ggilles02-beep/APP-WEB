// Paramètres société (Administration) : arbre des rubriques et leurs réglages.
// Les rubriques « form » sont des formulaires génériques décrits ici ; « page » ont un écran dédié ;
// « soon » sont affichées dans le menu avec la mention « à venir ».
import { activeStrings, itemsFromStrings, joinValue, splitValue, type ValueItem } from "@/lib/valeurs";
import type { TenantSettings } from "./metiers";

export type SocField = {
  key: string;
  label: string;
  type: "text" | "number" | "select" | "bool" | "textarea" | "date" | "email";
  options?: string[] | "vat" | "payment";
  def?: string | number | boolean;
  hint?: string;
  /** true = le réglage agit déjà dans le logiciel ; sinon « Bientôt pris en compte ». */
  applied?: boolean;
  suffix?: string;
};
export type SocRubrique = { slug: string; label: string; icon: string; kind: "form" | "page" | "soon"; intro?: string; fields?: SocField[] };
export type SocGroup = { key: string; label: string; icon: string; items: SocRubrique[] };

const soon = (slug: string, label: string, icon = "general"): SocRubrique => ({ slug, label, icon, kind: "soon" });

export const SOCIETE_TREE: SocGroup[] = [
  {
    key: "comptabilite",
    label: "Comptabilité",
    icon: "valorisation",
    items: [
      { slug: "coordonnees", label: "Coordonnées", icon: "etablissement", kind: "page" },
      {
        slug: "comptables",
        label: "Comptables",
        icon: "collaborateurs",
        kind: "form",
        intro: "Le cabinet ou la personne qui tient ta comptabilité. Sert pour la passation comptable.",
        fields: [
          { key: "cabinet", label: "Cabinet comptable", type: "text" },
          { key: "contact", label: "Interlocuteur", type: "text" },
          { key: "email", label: "E-mail", type: "email" },
          { key: "phone", label: "Téléphone", type: "text" },
          { key: "logiciel", label: "Logiciel de comptabilité", type: "select", options: ["EBP", "Sage", "Cegid", "Quadratus", "ACD", "Autre"], def: "EBP" },
        ],
      },
      {
        slug: "dates",
        label: "Dates et exercice",
        icon: "journee",
        kind: "form",
        intro: "Dates de l'exercice comptable en cours.",
        fields: [
          { key: "debutActivite", label: "Début d'activité", type: "date" },
          { key: "exerciceDebut", label: "Début de l'exercice", type: "date", def: `${new Date().getFullYear()}-01-01` },
          { key: "exerciceFin", label: "Fin de l'exercice", type: "date", def: `${new Date().getFullYear()}-12-31` },
          { key: "verrouillage", label: "Date de verrouillage", type: "date", applied: true, hint: "Aucune correction de ticket (vendeur, client, règlement, annulation) n'est possible pour les ventes faites jusqu'à cette date incluse." },
        ],
      },
      {
        slug: "dossier",
        label: "Paramétrage du dossier",
        icon: "general",
        kind: "form",
        fields: [
          { key: "decimales", label: "Nombre de décimales", type: "number", def: 2 },
          { key: "pays", label: "Pays", type: "text", def: "France" },
          { key: "fuseau", label: "Fuseau horaire", type: "select", options: ["Europe/Paris", "America/Martinique", "America/Guadeloupe", "Indian/Reunion", "America/Cayenne", "Pacific/Noumea", "Pacific/Tahiti"], def: "Europe/Paris" },
        ],
      },
      soon("divers", "Divers"),
    ],
  },
  {
    key: "gestion",
    label: "Gestion commerciale",
    icon: "gestion",
    items: [
      {
        slug: "defaut",
        label: "Paramètres par défaut",
        icon: "general",
        kind: "form",
        fields: [],
      },
      {
        slug: "preferences",
        label: "Préférences",
        icon: "general",
        kind: "form",
        fields: [
          // Anciennes « Valeurs par défaut » (GYL 18 déc.) : réunies ici, mêmes réglages.
          { key: "reglement", label: "Mode de règlement par défaut", type: "select", options: "payment" },
          { key: "unite", label: "Unité de vente par défaut", type: "select", options: ["Pièce", "Kg", "Litre", "Heure", "Mètre"], def: "Pièce" },
          { key: "confirmerSuppression", label: "Demander confirmation avant une suppression", type: "bool", def: true },
          { key: "lignesParPage", label: "Lignes par page dans les listes", type: "number", def: 50 },
          { key: "triArticles", label: "Tri des articles", type: "select", options: ["Nom", "Référence", "Catégorie"], def: "Nom" },
          { key: "afficherHT", label: "Afficher aussi les montants HT dans les listes", type: "bool", def: false },
          { key: "fondFourmi", label: "Fourmi en fond de l'écran d'accueil", type: "bool", def: true, applied: true },
          { key: "aideFourmi", label: "Fourmi qui répond aux questions (aide à l'utilisation)", type: "bool", def: true, applied: true },
        ],
      },
      { slug: "etablissements", label: "Établissements et dépôts", icon: "etablissement", kind: "page" },
      {
        slug: "articles",
        label: "Articles",
        icon: "articles",
        kind: "form",
        fields: [
          { key: "codeAuto", label: "Code article automatique (sinon saisi à la main, unique)", type: "bool", def: false, applied: true, hint: "Changer de mode ne modifie pas les codes existants." },
          { key: "prefixe", label: "Préfixe du code article (mode automatique)", type: "text", def: "ART", applied: true },
          { key: "longueur", label: "Nombre de chiffres du compteur", type: "number", def: 5, applied: true },
          { key: "prochain", label: "Prochain numéro (0 = suite du plus grand code existant)", type: "number", def: 0, applied: true },
          { key: "referenceObligatoire", label: "En mode manuel, code article obligatoire", type: "bool", def: true, applied: true },
          { key: "prixAchatObligatoire", label: "Prix d'achat obligatoire", type: "bool", def: false, applied: true },
          { key: "garantieMois", label: "Durée de garantie par défaut des articles sans durée propre (0 = aucune garantie)", type: "number", def: 0, suffix: "mois", applied: true },
          { key: "garantieAlerteJours", label: "Garanties qui expirent bientôt : délai d'alerte", type: "number", def: 30, suffix: "jours", applied: true },
          { key: "garantieTicket", label: "Imprimer la date de fin de garantie sur le ticket", type: "bool", def: true, applied: true },
          { key: "garantieConditions", label: "Conditions de garantie imprimées en pied du ticket et de la facture (vide = texte par défaut)", type: "textarea", applied: true },
          { key: "groupesPartages", label: "Groupes d'options partagés (restauration) : une ligne par groupe, « Accompagnement : Frites +1,50, Salade, Légumes ; choix 2 » (ou min 1 ; max 3 ; facultatif ; bar), supplément « +1,50 »", type: "textarea", applied: true },
          { key: "garantieMasquer", label: "Masquer les conditions de garantie (les dates restent imprimées)", type: "bool", def: false, applied: true },
        ],
      },
      { slug: "listes-articles", label: "Listes de choix (articles)", icon: "liste", kind: "page" },
      { slug: "fournisseurs", label: "Fichier fournisseurs", icon: "clients", kind: "page" },
      { slug: "dimensions", label: "Grille de dimension", icon: "liste", kind: "page" },
      { slug: "masques", label: "Masque de dimension", icon: "liste", kind: "page" },
      soon("prestation", "Prestations", "vendeur"),
      {
        slug: "stock",
        label: "Stock",
        icon: "stock",
        kind: "form",
        fields: [
          { key: "seuilAlerte", label: "Seuil d'alerte de stock bas", type: "number", def: 5, applied: true, hint: "Utilisé par le tableau de bord du stock." },
          { key: "seuilMaxi", label: "Seuil d'alerte de stock maxi", type: "number", def: 0, applied: true, hint: "0 = pas de seuil maxi. Doit dépasser le seuil bas." },
          { key: "frontOffice", label: "Module Stock sur les caisses (demande de transfert, disponible magasin et central, sans prix d'achat)", type: "bool", def: true, applied: true },
          { key: "cycleInventaire", label: "Cycle des inventaires tournants (un article compté depuis moins de ce délai n'est pas reproposé)", type: "number", def: 90, suffix: "jours", applied: true },
          { key: "valorisation", label: "Méthode de valorisation", type: "select", options: ["Prix d'achat de la fiche article", "Prix moyen pondéré (PMP)", "Dernier prix d'achat"], def: "Prix d'achat de la fiche article" },
        ],
      },
      {
        slug: "clients",
        label: "Clients et fournisseurs",
        icon: "clients",
        kind: "form",
        fields: [
          { key: "numerotation", label: "Code client automatique (sinon saisi à la main, unique)", type: "bool", def: true, applied: true, hint: "Changer de mode ne modifie pas les codes existants." },
          { key: "prefixe", label: "Préfixe du code client", type: "text", def: "CLI", applied: true },
          { key: "longueur", label: "Longueur du code client", type: "number", suffix: "chiffres", def: 6, applied: true },
          { key: "prochain", label: "Prochain numéro client", type: "number", def: 0, applied: true, hint: "0 = suite du plus grand code existant." },
          { key: "numerotationF", label: "Code fournisseur automatique (sinon saisi à la main, unique)", type: "bool", def: true, applied: true, hint: "Changer de mode ne modifie pas les codes existants." },
          { key: "prefixeF", label: "Préfixe du code fournisseur", type: "text", def: "F", applied: true },
          { key: "longueurF", label: "Longueur du code fournisseur", type: "number", suffix: "chiffres", def: 4, applied: true },
          { key: "prochainF", label: "Prochain numéro fournisseur", type: "number", def: 0, applied: true, hint: "0 = suite du plus grand code existant." },
        ],
      },
      {
        // GYL 11 déc. : gestion des doublons (clients, prospects, fournisseurs, établissements, commerciaux).
        slug: "doublons",
        label: "Gestion des doublons",
        icon: "clients",
        kind: "form",
        fields: [
          { key: "actif", label: "Activer la gestion des doublons", type: "bool", def: false, applied: true },
          { key: "nom", label: "Même nom (sans tenir compte des accents, majuscules ni de l'ordre nom / prénom)", type: "bool", def: true, applied: true },
          { key: "email", label: "Même e-mail", type: "bool", def: true, applied: true },
          { key: "telephone", label: "Même téléphone", type: "bool", def: true, applied: true },
          { key: "siret", label: "Même SIRET", type: "bool", def: true, applied: true },
        ],
      },
      {
        // GYL 19 déc. : sortis de « Codes et longueur », qui ne garde que les codes.
        slug: "delais",
        label: "Délais et conservation",
        icon: "clients",
        kind: "form",
        fields: [
          { key: "delaiFournisseur", label: "Délai de paiement fournisseurs", type: "number", def: 30, suffix: "jours", applied: true },
          { key: "rgpdMois", label: "Anonymiser un client inactif après", type: "number", def: 36, suffix: "mois", hint: "Durée de conservation conseillée par la CNIL : 3 ans après le dernier achat." },
        ],
      },
      { slug: "listes-clients", label: "Listes de choix (clients)", icon: "liste", kind: "page" },
      {
        slug: "formatage",
        label: "Formatage des zones clients",
        icon: "editer",
        kind: "form",
        fields: [
          { key: "nomMajuscules", label: "Nom des clients en majuscules", type: "bool", def: false, applied: true },
          { key: "telephone", label: "Format du téléphone", type: "select", options: ["06 12 34 56 78", "+33 6 12 34 56 78", "Libre"], def: "Libre", applied: true },
          { key: "emailMinuscules", label: "E-mail en minuscules", type: "bool", def: true, applied: true },
        ],
      },
      {
        slug: "documents-saisie",
        label: "Documents : saisie",
        icon: "document",
        kind: "form",
        fields: [
          { key: "validiteDevis", label: "Validité d'un devis", type: "number", def: 30, suffix: "jours" },
        ],
      },
      {
        slug: "documents-traitement",
        label: "Documents : traitement",
        icon: "document",
        kind: "form",
        intro: "Mentions imprimées en bas des factures.",
        fields: [
          { key: "conditions", label: "Conditions de paiement", type: "textarea", def: "Paiement à réception de facture." },
        ],
      },
      { slug: "comptes", label: "Comptes comptables", icon: "liste", kind: "page" },
      { slug: "familles-comptables", label: "Familles comptables", icon: "liste", kind: "page" },
      { slug: "passation", label: "Passation comptable", icon: "export", kind: "page" },
      { slug: "fec", label: "FEC", icon: "export", kind: "page" },
      soon("cloture-stock", "Clôture comptable de stock", "cloture"),
      soon("front-office", "Front office", "caisse"),
      soon("hors-ligne", "Caisse hors connexion", "caisse"),
      soon("connexions", "Connexions externes", "modifier"),
      { slug: "echanges", label: "Échanges de données", icon: "modifier", kind: "page" },
      { slug: "liaisons", label: "Liaisons avec d'autres logiciels", icon: "modifier", kind: "page" },
      {
        slug: "mail",
        label: "Envoi de mail",
        icon: "document",
        kind: "form",
        intro: "Textes utilisés pour envoyer un ticket ou une facture par e-mail.",
        fields: [
          { key: "expediteur", label: "Nom de l'expéditeur", type: "text" },
          { key: "reponse", label: "Adresse de réponse", type: "email" },
          { key: "objet", label: "Objet du mail", type: "text", def: "Votre ticket de caisse" },
          { key: "message", label: "Message", type: "textarea", def: "Bonjour,\nVeuillez trouver ci-joint votre ticket.\nMerci de votre visite !" },
          { key: "copie", label: "Recevoir une copie cachée à", type: "email" },
        ],
      },
      {
        slug: "tarifs",
        label: "Tarifs",
        icon: "tarifs",
        kind: "form",
        fields: [
          { key: "remiseMaxVendeur", label: "Remise maximale d'un vendeur", type: "number", def: 100, suffix: "%", applied: true, hint: "Au-delà, la caisse refuse la remise (le gérant n'est pas limité)." },
          { key: "prixSaisis", label: "Prix saisis", type: "select", options: ["TTC", "HT"], def: "TTC" },
          { key: "margeAlerte", label: "Alerter si la marge est inférieure à", type: "number", def: 0, suffix: "%" },
        ],
      },
      {
        slug: "logistique",
        label: "Logistique",
        icon: "stock",
        kind: "form",
        fields: [
          { key: "actif", label: "Activer les expéditions (Gestion › Vente négoce)", type: "bool", def: false, applied: true },
          { key: "transporteurs", label: "Transporteurs (un par ligne)", type: "textarea", def: "Colissimo\nChronopost\nTransporteur du client\nRetrait sur place", applied: true },
          { key: "colis", label: "Nombre de colis proposé", type: "number", def: 1, applied: true },
        ],
      },
      { slug: "import", label: "Import de données", icon: "nouveau", kind: "page" },
      { slug: "export", label: "Export de données", icon: "export", kind: "page" },
      { slug: "taches", label: "Tâches planifiées", icon: "journee", kind: "page" },
      {
        slug: "crm",
        label: "CRM",
        icon: "prospects",
        kind: "form",
        fields: [
          { key: "actif", label: "Activer le CRM", type: "bool", def: true, applied: true },
          { key: "etapes", label: "Étapes du pipeline (séparées par des virgules)", type: "text", def: "Nouveau, Qualifié, Proposition, Négociation, Gagné, Perdu", applied: true },
          { key: "relanceInactif", label: "Relancer un client sans achat depuis", type: "number", def: 90, suffix: "jours", applied: true },
          { key: "relanceProspect", label: "Relancer un prospect sans contact depuis", type: "number", def: 7, suffix: "jours", applied: true },
          { key: "consentementObligatoire", label: "Campagnes : seulement aux clients ayant donné leur consentement", type: "bool", def: true },
        ],
      },
      {
        slug: "abonnements",
        label: "Abonnements",
        icon: "fidelite",
        kind: "form",
        fields: [
          { key: "auto", label: "Générer automatiquement les factures échues à l'ouverture des abonnements", type: "bool", def: true, applied: true },
          { key: "delaiJours", label: "Délai de paiement proposé pour un nouvel abonnement", type: "number", def: 30, suffix: "jours", applied: true },
          { key: "jour", label: "Jour de facturation proposé (1 à 28)", type: "number", def: 1, applied: true },
        ],
      },
      {
        slug: "relances",
        label: "Relances de factures",
        icon: "journee",
        kind: "form",
        fields: [
          { key: "delai1", label: "Proposer la 1re relance après", type: "number", def: 1, suffix: "jours de retard", applied: true },
          { key: "delai2", label: "Proposer la 2e relance après", type: "number", def: 15, suffix: "jours de retard", applied: true },
          { key: "delai3", label: "Proposer la 3e relance après", type: "number", def: 30, suffix: "jours de retard", applied: true },
          { key: "objet1", label: "Courrier 1re relance : objet", type: "text", applied: true },
          { key: "corps1", label: "Courrier 1re relance : texte", type: "textarea", applied: true },
          { key: "objet2", label: "Courrier 2e relance : objet", type: "text", applied: true },
          { key: "corps2", label: "Courrier 2e relance : texte", type: "textarea", applied: true },
          { key: "objet3", label: "Courrier 3e relance (mise en demeure) : objet", type: "text", applied: true },
          { key: "corps3", label: "Courrier 3e relance (mise en demeure) : texte", type: "textarea", applied: true },
        ],
      },
      soon("listes-cadeaux", "Listes cadeaux", "fidelite"),
      soon("omnicanal", "Omnicanal", "modifier"),
      soon("mobilite", "Solution de mobilité", "postes"),
      soon("web-services", "Web services", "modifier"),
      soon("complements-fo", "Compléments front office", "caisse"),
    ],
  },
  { key: "liaison", label: "Liaison modules", icon: "modifier", items: [soon("planning", "Planning du personnel", "journee")] },
  {
    key: "production",
    label: "Gestion de production",
    icon: "stock",
    items: [
      soon("prod-general", "Paramètres généraux"),
      soon("prod-documents", "Préférences documents", "document"),
      soon("nomenclatures", "Nomenclatures", "liste"),
      soon("besoins", "Calcul des besoins", "valorisation"),
    ],
  },
  {
    key: "administration",
    label: "Administration système",
    icon: "parametres",
    items: [
      { slug: "utilisateurs", label: "Utilisateurs", icon: "collaborateurs", kind: "page" },
      { slug: "droits", label: "Droits et autorisations", icon: "collaborateurs", kind: "page" },
      { slug: "langue", label: "Langue", icon: "document", kind: "page" },
      soon("distribution", "Distribution des mises à jour", "export"),
      { slug: "journal", label: "Journal des évènements", icon: "liste", kind: "page" },
    ],
  },
];

export const SOCIETE_BASE = "/app/parametres/societe";
/** Rubriques regroupées en onglets sous une rubrique parente (GYL 18 déc.). Les anciennes adresses redirigent vers le parent. */
export const ONGLETS_RUBRIQUE: Record<string, { slug: string; label: string }[]> = {
  defaut: [{ slug: "preferences", label: "Préférences" }, { slug: "documents-saisie", label: "Document saisi" }, { slug: "documents-traitement", label: "Document traitement" }],
  clients: [{ slug: "clients", label: "Codes et longueur" }, { slug: "delais", label: "Délais et conservation" }, { slug: "doublons", label: "Gestion des doublons" }, { slug: "listes-clients", label: "Listes de choix" }, { slug: "formatage", label: "Formatage des zones clients" }],
  dossier: [{ slug: "dossier", label: "Paramétrage" }, { slug: "comptes", label: "Compte comptable" }, { slug: "familles-comptables", label: "Familles comptables" }, { slug: "passation", label: "Passation comptable" }, { slug: "fec", label: "FEC" }],
};
export const PARENT_RUBRIQUE: Record<string, string> = Object.fromEntries(Object.entries(ONGLETS_RUBRIQUE).flatMap(([p, l]) => l.filter((o) => o.slug !== p).map((o) => [o.slug, p])));

export function findRubrique(slug: string) {
  for (const g of SOCIETE_TREE) {
    const r = g.items.find((i) => i.slug === slug);
    if (r) return { group: g, rub: r };
  }
  return null;
}

type Val = string | number | boolean;
/** Valeur d'un réglage société, ou sa valeur par défaut. */
export function soc(s: TenantSettings, slug: string, key: string): Val | undefined {
  const v = s.company?.[slug]?.[key];
  if (v !== undefined && v !== "") return v;
  return findRubrique(slug)?.rub.fields?.find((f) => f.key === key)?.def;
}
export const socNum = (s: TenantSettings, slug: string, key: string) => Number(soc(s, slug, key) ?? 0) || 0;
export const socBool = (s: TenantSettings, slug: string, key: string) => soc(s, slug, key) === true;
export const socStr = (s: TenantSettings, slug: string, key: string) => String(soc(s, slug, key) ?? "");

// ---- Droits des vendeurs ----
export type DroitKey = "gestion" | "clients" | "remises" | "corrections" | "cloture" | "tiroir";
export const DROITS: Record<DroitKey, string> = {
  gestion: "Accès au module Gestion (chiffres, stock, articles)",
  clients: "Accès au module Clients",
  remises: "Faire des remises à la caisse",
  corrections: "Corriger un ticket (client, informations du ticket ; l'annulation reste réservée au gérant)",
  cloture: "Faire la clôture de caisse (Z)",
  tiroir: "Ouvrir le tiroir-caisse sans vente (ouverture notée dans le journal des évènements)",
};
/** Droits refusés aux vendeurs tant que le gérant ne les a pas donnés. */
const DROITS_FERMES: DroitKey[] = ["tiroir"];
export function droitsVendeur(s: TenantSettings): Record<DroitKey, boolean> {
  const d = s.company?.droits ?? {};
  return Object.fromEntries((Object.keys(DROITS) as DroitKey[]).map((k) => [k, DROITS_FERMES.includes(k) ? d[k] === true : d[k] !== false])) as Record<DroitKey, boolean>;
}
export function aLeDroit(role: string, s: TenantSettings, k: DroitKey) {
  return role === "gerant" || droitsVendeur(s)[k];
}

/** Remise maximale (en %) : 100 pour le gérant ; pour un vendeur, 0 sans le droit « remises ». */
export function maxRemise(role: string, s: TenantSettings) {
  if (role === "gerant") return 100;
  if (!droitsVendeur(s).remises) return 0;
  return Math.min(100, Math.max(0, socNum(s, "tarifs", "remiseMaxVendeur")));
}

// ---- Comptes comptables ----
export type Comptes = { ventes: Record<string, string>; tva: Record<string, string>; reglements: Record<string, string>; clientDivers: string; journal: string; ecartPlus: string; ecartMoins: string;
  /** Comptes auxiliaires des tiers : collectifs, génération automatique, préfixes et longueur. */
  auxAuto: boolean; collectifClient: string; collectifFournisseur: string; auxPrefixeClient: string; auxPrefixeFournisseur: string; auxLongueur: number;
  /** Nombre de chiffres des comptes généraux (6 à 10) ; les comptes plus courts sont complétés de zéros à droite. */
  longueur: number };
/** Complète un compte numérique de zéros à droite jusqu'à la longueur réglée (les codes non numériques restent tels quels). */
export function padCompte(v: string, n: number): string { return /^\d+$/.test(v) && v.length < n ? v.padEnd(n, "0") : v; }
const RATE_SALES: Record<number, [string, string]> = { 2000: ["707100", "445711"], 1000: ["707200", "445712"], 550: ["707300", "445713"], 210: ["707400", "445714"], 0: ["707900", ""] };
const PAY_ACCOUNTS: Record<string, string> = { especes: "530000", cb: "511200", cheque: "511100", ticket_resto: "511300", avoir: "419100" };
export function comptesFor(s: TenantSettings): Comptes {
  const c = (s.company?.comptes ?? {}) as Partial<Comptes>;
  const ventes: Record<string, string> = {};
  const tva: Record<string, string> = {};
  for (const r of s.vatRates) {
    ventes[r] = c.ventes?.[r] || RATE_SALES[r]?.[0] || "707000";
    tva[r] = c.tva?.[r] ?? RATE_SALES[r]?.[1] ?? "445710";
  }
  const reglements: Record<string, string> = {};
  for (const m of s.paymentMethods) reglements[m] = c.reglements?.[m] || PAY_ACCOUNTS[m] || "511000";
  const L = Math.min(10, Math.max(6, Math.round(Number(c.longueur)) || 6));
  const P = (v: string) => padCompte(v, L);
  for (const k of Object.keys(ventes)) ventes[k] = P(ventes[k]);
  for (const k of Object.keys(tva)) tva[k] = P(tva[k]);
  for (const k of Object.keys(reglements)) reglements[k] = P(reglements[k]);
  return {
    ventes, tva, reglements, longueur: L,
    clientDivers: P(c.clientDivers || "411000"),
    journal: c.journal || "VE",
    ecartPlus: P(c.ecartPlus || "758000"),
    ecartMoins: P(c.ecartMoins || "658000"),
    auxAuto: c.auxAuto !== false,
    collectifClient: P(c.collectifClient || "411000"),
    collectifFournisseur: P(c.collectifFournisseur || "401000"),
    auxPrefixeClient: c.auxPrefixeClient ?? "C",
    auxPrefixeFournisseur: c.auxPrefixeFournisseur ?? "F",
    auxLongueur: Math.min(10, Math.max(3, Number(c.auxLongueur) || 6)),
  };
}

// ---- Établissements et dépôts ----
export type Etablissement = {
  code: string; name: string; address?: string; zip?: string; city?: string; siret?: string;
  /** Fiche complète (comme la fiche client) : communication, identifiants, responsable… */
  profile?: Record<string, string>; closed?: boolean;
  createdAt?: string; createdBy?: string; updatedAt?: string; updatedBy?: string;
};
/** Dépôt rattaché à un établissement (GYL 10 déc. : un établissement peut avoir plusieurs dépôts ; type Magasin créé d'office, Caisse = dépôt propre à une caisse). */
export type Depot = { code: string; name: string; etablissement: string; type?: string; caisse?: string };
export const TYPES_DEPOT = ["Magasin", "Réserve", "Caisse", "Entrepôt", "Autre"];
/** Prochain code de dépôt libre (D01, D02…). */
export const prochainCodeDepot = (depots: Depot[]) => "D" + String(Math.max(0, ...depots.map((d) => (/^D\d+$/.test(d.code) ? Number(d.code.slice(1)) : 0))) + 1).padStart(2, "0");
export function etablissementsFor(s: TenantSettings): { etablissements: Etablissement[]; depots: Depot[] } {
  const e = s.company?.etablissements as Etablissement[] | undefined;
  const d = s.company?.depots as Depot[] | undefined;
  return {
    etablissements: e?.length ? e : [{ code: "E01", name: "Établissement principal", address: s.shop?.address, zip: s.shop?.zip, city: s.shop?.city, siret: s.shop?.siret }],
    depots: d?.length ? d : [{ code: "D01", name: "Principal", etablissement: "E01" }],
  };
}

/** Met en forme un nom / téléphone / e-mail client selon « Formatage des zones clients ». */
export function formatClient(s: TenantSettings, v: { name: string; email?: string | null; phone?: string | null }) {
  let { name, email, phone } = v;
  if (socBool(s, "formatage", "nomMajuscules")) name = name.toUpperCase();
  if (email && soc(s, "formatage", "emailMinuscules") !== false) email = email.toLowerCase();
  const fmt = socStr(s, "formatage", "telephone");
  if (phone && fmt !== "Libre") {
    const digits = phone.replace(/\D/g, "").replace(/^33/, "0");
    if (/^0\d{9}$/.test(digits)) {
      const pairs = digits.match(/\d{2}/g)!.join(" ");
      phone = fmt.startsWith("+33") ? `+33 ${digits.slice(1, 2)} ${digits.slice(2).match(/\d{2}/g)!.join(" ")}` : pairs;
    }
  }
  return { name, email, phone };
}

// ---- Listes de choix de la fiche client (Paramètres société > Listes de choix) ----
/** Régions de France : 13 métropolitaines puis 5 d'outre-mer (GYL 18 déc.). Complétées sans doublon dans les listes existantes. */
export const REGIONS_FRANCE = ["Auvergne-Rhône-Alpes", "Bourgogne-Franche-Comté", "Bretagne", "Centre-Val de Loire", "Corse", "Grand Est", "Hauts-de-France", "Île-de-France", "Normandie", "Nouvelle-Aquitaine", "Occitanie", "Pays de la Loire", "Provence-Alpes-Côte d'Azur", "Guadeloupe", "Martinique", "Guyane", "La Réunion", "Mayotte"];
export type ListeKey = "civilites" | "formes" | "pays" | "regions" | "nationalites" | "langues" | "zones" | "origines" | "secteurs";
export const LISTES: Record<ListeKey, { label: string; def: string[] }> = {
  civilites: { label: "Civilités", def: ["M.", "Mme"] },
  formes: { label: "Formes juridiques", def: ["EI", "Micro-entreprise", "EURL", "SARL", "SAS", "SASU", "SA", "SCI", "SNC", "Association"] },
  pays: { label: "Pays", def: ["France", "Guadeloupe", "Martinique", "Guyane", "La Réunion", "Mayotte", "Belgique", "Suisse", "Luxembourg", "Allemagne", "Espagne", "Italie", "Royaume-Uni", "États-Unis", "Canada"] },
  regions: { label: "Régions", def: REGIONS_FRANCE },
  nationalites: { label: "Nationalités", def: ["Française", "Belge", "Suisse", "Allemande", "Espagnole", "Italienne", "Britannique", "Américaine"] },
  langues: { label: "Langues", def: ["Français", "Anglais", "Espagnol", "Allemand", "Italien", "Créole"] },
  zones: { label: "Zones", def: ["Centre-ville", "Agglomération", "Département", "Hors département"] },
  origines: { label: "Origines du client", def: ["Passage", "Bouche-à-oreille", "Recommandation", "Internet", "Réseaux sociaux", "Publicité", "Salon / événement"] },
  secteurs: { label: "Secteurs d'activité", def: ["Commerce", "Restauration", "Hôtellerie", "Services", "Artisanat", "Industrie", "Santé", "Administration", "Association"] },
};
export function listesFor(s: TenantSettings): Record<ListeKey, string[]> {
  const items = listesItems(s);
  return Object.fromEntries((Object.keys(LISTES) as ListeKey[]).map((k) => [k, items[k].filter((x) => x.active).map((x) => x.label)])) as Record<ListeKey, string[]>;
}
export function listesItems(s: TenantSettings): Record<ListeKey, ValueItem[]> {
  const items = (s.company?.listesItems ?? {}) as Record<string, ValueItem[]>;
  const saved = (s.company?.listes ?? {}) as Partial<Record<ListeKey, string[]>>;
  const out = Object.fromEntries((Object.keys(LISTES) as ListeKey[]).map((k) => [k, items[`c_${k}`] ?? (saved[k] ?? LISTES[k].def).map((v) => ({ code: "", label: v, active: true }))])) as Record<ListeKey, ValueItem[]>;
  // Régions : les régions de France absentes sont ajoutées à la suite (sans toucher aux valeurs déjà saisies).
  const deja = new Set(out.regions.map((x) => x.label.trim().toLowerCase()));
  out.regions = [...out.regions, ...REGIONS_FRANCE.filter((r) => !deja.has(r.toLowerCase())).map((r) => ({ code: "", label: r, active: true }))];
  return out;
}

// ---- Listes de choix de la fiche article (Paramètres société > Listes de choix (articles)) ----
// Rayon, famille et marque : « code - libellé » (le code est facultatif).
export type ListeArticleKey = "rayons" | "familles" | "saisons" | "marques" | "collections" | "divisions" | "tailles" | "couleurs" | "etiquettes" | "tarifs" | "unites" | "valeursOptions";
export const LISTES_ARTICLES: Record<ListeArticleKey, { label: string; def: string[]; hint?: string }> = {
  rayons: { label: "Rayons", def: [], hint: "Ex. 001 - Femme" },
  familles: { label: "Familles", def: [], hint: "Ex. 010 - Chaussures" },
  saisons: { label: "Saisons", def: [], hint: "Ex. PE27 - Printemps-été 2027" },
  marques: { label: "Marques", def: [], hint: "Ex. 100 - Marque maison" },
  collections: { label: "Collections", def: [], hint: "Ex. Été 2027" },
  divisions: { label: "Divisions commerciales", def: [] },
  tailles: { label: "Tailles", def: ["XS", "S", "M", "L", "XL", "TU"] },
  couleurs: { label: "Couleurs", def: ["Noir", "Blanc", "Gris", "Bleu", "Rouge", "Vert", "Beige"] },
  etiquettes: { label: "Modèles d'étiquettes", def: ["Étiquette standard", "Étiquette rayon"] },
  tarifs: { label: "Catégories de tarif", def: ["Tarif normal", "Promotion", "Déstockage"] },
  unites: { label: "Unités de facturation", def: ["Pièce", "Kg", "Litre", "Mètre", "Heure", "Lot"] },
  valeursOptions: { label: "Options de restauration", def: ["Saignant", "À point", "Bien cuit", "Poivre", "Roquefort", "Frites", "Salade", "Légumes"], hint: "Ex. Frites +1,50 (supplément après le +)" },
};
export function listesArticlesFor(s: TenantSettings): Record<ListeArticleKey, string[]> {
  const items = listesArticlesItems(s);
  return Object.fromEntries((Object.keys(LISTES_ARTICLES) as ListeArticleKey[]).map((k) => [k, activeStrings(items[k])])) as Record<ListeArticleKey, string[]>;
}
/** Toutes les valeurs (actives ou non) avec code et libellé, dans l'ordre. */
export function listesArticlesItems(s: TenantSettings): Record<ListeArticleKey, ValueItem[]> {
  const items = (s.company?.listesItems ?? {}) as Record<string, ValueItem[]>;
  const saved = (s.company?.listesArticles ?? {}) as Partial<Record<ListeArticleKey, string[]>>;
  return Object.fromEntries((Object.keys(LISTES_ARTICLES) as ListeArticleKey[]).map((k) => [k, items[`a_${k}`] ?? itemsFromStrings(saved[k] ?? LISTES_ARTICLES[k].def)])) as Record<ListeArticleKey, ValueItem[]>;
}

// ---- Sous-familles (GYL 10 déc., Paramètres › Articles) : chaque sous-famille appartient à une famille ----
export type SousFamille = { famille: string; code: string; label: string; active: boolean };
export function sousFamillesFor(s: TenantSettings): SousFamille[] {
  return ((s.company?.sousFamilles ?? []) as SousFamille[]).filter((x) => x && x.label);
}
/** Listes gérées dans Paramètres › Articles (retirées de la page « Listes de choix (articles) » pour ne pas les avoir deux fois). */
export const LISTES_PARAM_ARTICLES: ListeArticleKey[] = ["rayons", "familles", "saisons"];
/** Famille de la liste qui correspond à la valeur enregistrée sur un article (« 010 - Chaussures » ou « Chaussures »). */
export function familleDe(value: unknown, familles: ValueItem[]): ValueItem | undefined {
  const v = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (!v) return undefined;
  const lib = splitValue(String(value)).label.toLowerCase();
  return familles.find((f) => joinValue(f).toLowerCase() === v) ?? familles.find((f) => f.label.toLowerCase() === v) ?? familles.find((f) => f.label.toLowerCase() === lib);
}
/** Sous-familles proposées dans la fiche article et la recherche : famille telle qu'elle s'affiche, valeur de la sous-famille. */
export type SousFamilleChoix = { famille: string; value: string; active: boolean };
export function sousFamillesChoix(s: TenantSettings): SousFamilleChoix[] {
  const fam = listesArticlesItems(s).familles;
  return sousFamillesFor(s).flatMap((x) => {
    const f = fam.find((y) => y.label === x.famille);
    return f ? [{ famille: joinValue(f), value: joinValue(x), active: x.active }] : [];
  });
}
/** La sous-famille enregistrée sur un article correspond-elle à cette sous-famille (de cette famille) ? */
export function estSousFamille(p: Record<string, unknown>, sf: SousFamille, familles: ValueItem[]): boolean {
  const v = typeof p.sousFamille === "string" ? p.sousFamille.trim().toLowerCase() : "";
  if (!v || familleDe(p.famille, familles)?.label !== sf.famille) return false;
  return v === joinValue(sf).toLowerCase() || v === sf.label.toLowerCase();
}

// ---- Fichier fournisseurs (Paramètres société > Fichier fournisseurs, ou création rapide depuis la fiche article) ----
export type Fournisseur = {
  code: string; name: string; contact: string; email: string; phone: string; delai: number | null;
  /** Fiche complète (adresse, communication, conditions d'achat…), comme la fiche client. */
  profile?: Record<string, string>;
  closed?: boolean; marketing?: boolean;
  createdAt?: string; createdBy?: string; updatedAt?: string; updatedBy?: string;
};
export function fournisseursFor(s: TenantSettings): Fournisseur[] {
  return ((s.company?.fournisseurs ?? []) as Fournisseur[]).filter((f) => f && f.name);
}
/** Valeur d'une liste : « code - libellé », ou le libellé seul. */
export const valeurListe = (code: string, libelle: string) => (code ? `${code} - ${libelle}` : libelle);

// ---- Dimensions et grilles (tailles, couleurs… jusqu'à 6 dimensions par article) ----
export const MAX_DIMENSIONS = 6;
export const MAX_COMBINAISONS = 3000;
/** Au-delà, l'écran avertit qu'un très grand nombre d'articles dimensionnés va être créé. */
export const ALERTE_COMBINAISONS = 500;
export type Grille = { code: string; label: string; dim: number; values: string[]; items?: ValueItem[] };
const NOMS_DIM: Record<string, string[]> = {
  detail: ["Taille", "Couleur", "Longueur", "Matière", "Pointure", "Finition"],
  restauration: ["Option", "Cuisson", "Accompagnement", "Sauce", "Format", "Supplément"],
  services: ["Durée", "Niveau", "Option", "Format", "Lieu", "Supplément"],
};
const GRILLES_DEFAUT: Record<string, Grille[]> = {
  detail: [
    { code: "TAILLES", label: "Tailles XS à XXL", dim: 1, values: ["XS", "S", "M", "L", "XL", "XXL"] },
    { code: "POINTURES", label: "Pointures 36 à 46", dim: 5, values: ["36", "37", "38", "39", "40", "41", "42", "43", "44", "45", "46"] },
    { code: "COLORIS", label: "Coloris de base", dim: 2, values: ["Noir", "Blanc", "Gris", "Bleu", "Rouge", "Beige"] },
  ],
  restauration: [
    { code: "CUISSON", label: "Cuissons", dim: 2, values: ["Bleu", "Saignant", "À point", "Bien cuit"] },
    { code: "FORMAT", label: "Formats", dim: 5, values: ["Petit", "Moyen", "Grand"] },
  ],
  services: [{ code: "DUREES", label: "Durées", dim: 1, values: ["30 min", "45 min", "1 h", "1 h 30"] }],
};
export function dimensionsFor(s: TenantSettings, metier: string) {
  const d = (s.company?.dimensions ?? {}) as { nb?: number; noms?: string[]; actif?: boolean };
  const defNoms = NOMS_DIM[metier] ?? NOMS_DIM.detail;
  // Activées d'office en commerce de détail ; au choix du gérant en restauration (options) et en services (durées).
  const actif = d.actif ?? metier === "detail";
  const nb = Math.min(MAX_DIMENSIONS, Math.max(1, d.nb ?? MAX_DIMENSIONS));
  const noms = Array.from({ length: MAX_DIMENSIONS }, (_, i) => d.noms?.[i]?.trim() || defNoms[i]);
  return { actif, nb, noms };
}
export function grillesFor(s: TenantSettings, metier: string): Grille[] {
  const g = s.company?.grilles as Grille[] | undefined;
  // values = valeurs actives (proposées) ; items = toutes les valeurs avec code et état.
  return (g ?? GRILLES_DEFAUT[metier] ?? [])
    .filter((x) => x && x.code)
    .map((x) => {
      const items = x.items ?? itemsFromStrings(x.values ?? []).map((i) => ({ ...i, code: "", label: joinValue(i) }));
      return { ...x, items, values: items.filter((i) => i.active).map((i) => i.label) };
    });
}

// ---- Masques de dimensions : croisement ordonné de grilles (ex. « Vêtement » = Tailles × Coloris) ----
export type Masque = { code: string; label: string; grilles: string[] };
const MASQUES_DEFAUT: Record<string, Masque[]> = {
  detail: [
    { code: "VETEMENT", label: "Vêtement", grilles: ["TAILLES", "COLORIS"] },
    { code: "CHAUSSURE", label: "Chaussure", grilles: ["POINTURES", "COLORIS"] },
  ],
  restauration: [{ code: "VIANDE", label: "Plat avec cuisson", grilles: ["CUISSON", "FORMAT"] }],
  services: [{ code: "PRESTATION", label: "Prestation selon durée", grilles: ["DUREES"] }],
};
export function masquesFor(s: TenantSettings, metier = "detail"): Masque[] {
  const m = (s.company?.masques as Masque[] | undefined) ?? MASQUES_DEFAUT[metier] ?? [];
  return m.filter((x) => x && x.code && x.grilles?.length);
}
