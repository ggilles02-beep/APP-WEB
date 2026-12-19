// Catalogue des modèles d'analyse (module STATISTICS) : définitions pures, utilisables côté client et serveur.

/** « Mes modèles » d'analyse masqués pour l'instant (GYL, 9 déc. : « pour l'instant supprimer mes modèles d'analyses ») ; les modèles déjà enregistrés restent en base. */
export const MES_MODELES = false;

export type Source = "ventes" | "reglements" | "stock" | "achats" | "negoce";

export type AxeDef = { key: string; label: string; temps?: boolean; sources: Source[] };
export type MesureDef = { key: string; label: string; format: "eur" | "qte" | "pct" | "nb"; sources: Source[] };

export const AXES: AxeDef[] = [
  { key: "jour", label: "Jour", temps: true, sources: ["ventes", "reglements", "achats", "negoce"] },
  { key: "semaine", label: "Semaine", temps: true, sources: ["ventes", "reglements", "achats", "negoce"] },
  { key: "mois", label: "Mois", temps: true, sources: ["ventes", "reglements", "achats", "negoce"] },
  { key: "annee", label: "Année", temps: true, sources: ["ventes", "reglements", "achats", "negoce"] },
  { key: "joursemaine", label: "Jour de la semaine", temps: true, sources: ["ventes", "reglements"] },
  { key: "heure", label: "Heure", temps: true, sources: ["ventes", "reglements"] },
  { key: "article", label: "Article", sources: ["ventes", "stock", "achats", "negoce"] },
  { key: "generique", label: "Article générique", sources: ["ventes", "stock", "achats", "negoce"] },
  { key: "categorie", label: "Catégorie", sources: ["ventes", "stock", "achats", "negoce"] },
  { key: "rayon", label: "Rayon", sources: ["ventes", "stock", "achats", "negoce"] },
  { key: "famille", label: "Famille", sources: ["ventes", "stock", "achats", "negoce"] },
  { key: "sousFamille", label: "Sous-famille", sources: ["ventes", "stock", "achats", "negoce"] },
  { key: "marque", label: "Marque", sources: ["ventes", "stock", "achats", "negoce"] },
  { key: "collection", label: "Collection", sources: ["ventes", "stock", "achats", "negoce"] },
  { key: "saison", label: "Saison", sources: ["ventes", "stock", "achats", "negoce"] },
  { key: "fournisseur", label: "Fournisseur", sources: ["ventes", "stock", "achats", "negoce"] },
  { key: "dim1", label: "Dimension 1", sources: ["ventes", "stock", "achats", "negoce"] },
  { key: "dim2", label: "Dimension 2", sources: ["ventes", "stock", "achats", "negoce"] },
  { key: "dim3", label: "Dimension 3", sources: ["ventes", "stock", "achats", "negoce"] },
  { key: "tva", label: "Taux de TVA", sources: ["ventes", "negoce"] },
  { key: "vendeur", label: "Vendeur", sources: ["ventes", "reglements"] },
  { key: "caisse", label: "Caisse", sources: ["ventes", "reglements"] },
  { key: "client", label: "Client", sources: ["ventes", "reglements", "negoce"] },
  { key: "mode", label: "Mode de règlement", sources: ["reglements"] },
  { key: "service", label: "Service (sur place, à emporter…)", sources: ["ventes"] },
  { key: "table", label: "Table", sources: ["ventes"] },
  { key: "prestataire", label: "Prestataire", sources: ["ventes"] },
];

export const MESURES: MesureDef[] = [
  { key: "ca_ttc", label: "CA TTC", format: "eur", sources: ["ventes", "negoce"] },
  { key: "ca_ht", label: "CA HT", format: "eur", sources: ["ventes", "negoce"] },
  { key: "tva", label: "TVA collectée", format: "eur", sources: ["ventes", "negoce"] },
  { key: "quantite", label: "Quantité", format: "qte", sources: ["ventes", "negoce"] },
  { key: "tickets", label: "Tickets", format: "nb", sources: ["ventes", "reglements"] },
  { key: "panier", label: "Panier moyen TTC", format: "eur", sources: ["ventes"] },
  { key: "panier_ticket", label: "Panier moyen des tickets (TTC)", format: "eur", sources: ["ventes"] },
  { key: "articles_ticket", label: "Articles par ticket", format: "qte", sources: ["ventes"] },
  { key: "qte_ticket", label: "Quantité par ticket", format: "qte", sources: ["ventes"] },
  { key: "rang", label: "Rang", format: "nb", sources: ["ventes", "reglements", "stock", "achats", "negoce"] },
  { key: "remises", label: "Remises", format: "eur", sources: ["ventes"] },
  { key: "marge", label: "Marge HT", format: "eur", sources: ["ventes", "negoce"] },
  { key: "taux_marque", label: "Taux de marque", format: "pct", sources: ["ventes", "negoce"] },
  { key: "part", label: "Part du CA", format: "pct", sources: ["ventes", "negoce"] },
  { key: "montant", label: "Montant encaissé", format: "eur", sources: ["reglements"] },
  { key: "nb_reglements", label: "Nombre de règlements", format: "nb", sources: ["reglements"] },
  { key: "stock_qte", label: "Stock (quantité)", format: "qte", sources: ["stock"] },
  { key: "valeur_achat", label: "Valeur d'achat HT", format: "eur", sources: ["stock"] },
  { key: "valeur_vente", label: "Valeur de vente TTC", format: "eur", sources: ["stock"] },
  { key: "nb_articles", label: "Articles", format: "nb", sources: ["stock"] },
  { key: "ruptures", label: "Articles en rupture", format: "nb", sources: ["stock"] },
  { key: "montant_achat", label: "Montant des achats HT", format: "eur", sources: ["achats"] },
  { key: "qte_achat", label: "Quantité achetée", format: "qte", sources: ["achats"] },
  { key: "prix_moyen_achat", label: "Prix d'achat moyen HT", format: "eur", sources: ["achats"] },
  { key: "nb_receptions", label: "Réceptions", format: "nb", sources: ["achats"] },
  { key: "nb_factures", label: "Factures", format: "nb", sources: ["negoce"] },
  { key: "part_achat", label: "Part des achats", format: "pct", sources: ["achats"] },
];

export const PERIODES: Record<string, string> = {
  jour: "Aujourd'hui", hier: "Hier", semaine: "Cette semaine", mois: "Ce mois-ci", mois_prec: "Mois précédent",
  "30j": "30 derniers jours", annee: "Cette année", "12m": "12 derniers mois", perso: "Dates au choix",
};

export const GRAPHIQUES: Record<string, string> = { barres: "Barres", colonnes: "Colonnes", aucun: "Pas de graphique" };

export type Filtres = { caisse?: string; vendeur?: string; categorie?: string; rayon?: string; famille?: string; marque?: string; mode?: string; clientsSeuls?: boolean; etab?: string };

export type Modele = {
  id: string;
  nom: string;
  domaine: string;
  description: string;
  source: Source;
  axes: string[]; // 1 ou 2 regroupements
  mesures: string[];
  periode: string;
  tri: string; // clé de mesure, ou « axe » pour l'ordre naturel
  sens: "desc" | "asc";
  limite: number; // 0 = tout
  graphique: string;
  filtres?: Filtres;
  metiers?: string[]; // modèle proposé seulement pour ces métiers
  modules?: string[]; // modèle proposé seulement si ces modules sont actifs
  perso?: boolean;
  base?: string; // modèle d'origine
};

const M = (m: Omit<Modele, "tri" | "sens" | "limite" | "graphique"> & Partial<Pick<Modele, "tri" | "sens" | "limite" | "graphique">>): Modele => ({
  tri: m.axes.some((a) => AXES.find((x) => x.key === a)?.temps) ? "axe" : m.mesures.find((k) => k !== "rang") ?? m.mesures[0],
  sens: "desc",
  limite: 0,
  graphique: m.axes.some((a) => AXES.find((x) => x.key === a)?.temps) ? "colonnes" : "barres",
  ...m,
});

/** Modèles fournis : base de départ que l'on peut dupliquer et adapter. */
export const MODELES: Modele[] = [
  // Ventes
  M({ id: "ca-jour", nom: "Chiffre d'affaires par jour", domaine: "Ventes", description: "CA, tickets et panier moyen jour par jour.", source: "ventes", axes: ["jour"], mesures: ["ca_ttc", "ca_ht", "tickets", "panier"], periode: "mois" }),
  M({ id: "ca-mois", nom: "Évolution mensuelle sur 12 mois", domaine: "Ventes", description: "Tendance du CA, des tickets et du panier moyen mois par mois.", source: "ventes", axes: ["mois"], mesures: ["ca_ttc", "ca_ht", "tickets", "panier"], periode: "12m" }),
  M({ id: "ca-joursemaine", nom: "Ventes par jour de la semaine", domaine: "Ventes", description: "Quels jours vendent le plus.", source: "ventes", axes: ["joursemaine"], mesures: ["ca_ttc", "tickets", "panier"], periode: "12m" }),
  M({ id: "ca-heure", nom: "Ventes par heure", domaine: "Ventes", description: "Affluence et CA par tranche horaire, pour organiser le personnel.", source: "ventes", axes: ["heure"], mesures: ["ca_ttc", "tickets", "panier"], periode: "30j" }),
  // Palmarès
  M({ id: "palmares-article-ca", nom: "Palmarès des ventes par article (CA)", domaine: "Palmarès", description: "Classement des articles par chiffre d'affaires, avec rang et part du CA.", source: "ventes", axes: ["article"], mesures: ["rang", "ca_ttc", "quantite", "part", "marge"], periode: "mois", limite: 50 }),
  M({ id: "palmares-article-qte", nom: "Palmarès des ventes par article (quantité)", domaine: "Palmarès", description: "Classement des articles par quantité vendue.", source: "ventes", axes: ["article"], mesures: ["rang", "quantite", "ca_ttc", "part"], periode: "mois", limite: 50 }),
  M({ id: "palmares-fournisseur-ca", nom: "Palmarès des ventes par fournisseur (CA)", domaine: "Palmarès", description: "Classement des fournisseurs par chiffre d'affaires réalisé.", source: "ventes", axes: ["fournisseur"], mesures: ["rang", "ca_ttc", "quantite", "part", "marge", "taux_marque"], periode: "mois" }),
  M({ id: "palmares-fournisseur-qte", nom: "Palmarès des ventes par fournisseur (quantité)", domaine: "Palmarès", description: "Classement des fournisseurs par quantité vendue.", source: "ventes", axes: ["fournisseur"], mesures: ["rang", "quantite", "ca_ttc", "part"], periode: "mois" }),
  // Panier moyen
  M({ id: "panier-article", nom: "Panier moyen par article", domaine: "Panier moyen", description: "Pour chaque article : panier moyen des tickets qui le contiennent, articles par ticket.", source: "ventes", axes: ["article"], mesures: ["panier_ticket", "tickets", "articles_ticket", "qte_ticket", "ca_ttc"], periode: "mois", tri: "tickets", limite: 50 }),
  M({ id: "panier-fournisseur", nom: "Panier moyen par fournisseur", domaine: "Panier moyen", description: "Panier moyen des tickets contenant les articles de chaque fournisseur.", source: "ventes", axes: ["fournisseur"], mesures: ["panier_ticket", "tickets", "articles_ticket", "qte_ticket", "ca_ttc"], periode: "mois", tri: "tickets" }),
  M({ id: "panier-vendeur", nom: "Panier moyen par vendeur", domaine: "Panier moyen", description: "Panier moyen, nombre de tickets et articles par ticket de chaque vendeur.", source: "ventes", axes: ["vendeur"], mesures: ["panier_ticket", "tickets", "articles_ticket", "ca_ttc"], periode: "mois" }),
  M({ id: "panier-client", nom: "Panier moyen par client", domaine: "Panier moyen", description: "Panier moyen, fréquence d'achat et articles par ticket de chaque client.", source: "ventes", axes: ["client"], mesures: ["panier_ticket", "tickets", "articles_ticket", "ca_ttc"], periode: "12m", tri: "ca_ttc", limite: 50, modules: ["clients"] }),
  M({ id: "ca-annee", nom: "Comparatif annuel", domaine: "Ventes", description: "CA et marge année par année.", source: "ventes", axes: ["annee"], mesures: ["ca_ttc", "ca_ht", "marge", "tickets"], periode: "perso" }),
  // Articles
  M({ id: "top-articles", nom: "Top 20 des articles (CA)", domaine: "Articles", description: "Les articles qui rapportent le plus.", source: "ventes", axes: ["article"], mesures: ["ca_ttc", "quantite", "marge", "part"], periode: "mois", limite: 20 }),
  M({ id: "top-quantite", nom: "Top 20 des articles (quantité)", domaine: "Articles", description: "Les articles les plus vendus en volume.", source: "ventes", axes: ["article"], mesures: ["quantite", "ca_ttc"], periode: "mois", limite: 20 }),
  M({ id: "flop-articles", nom: "Articles qui vendent le moins", domaine: "Articles", description: "Les 20 articles vendus au plus faible CA.", source: "ventes", axes: ["article"], mesures: ["ca_ttc", "quantite"], periode: "mois", sens: "asc", limite: 20 }),
  M({ id: "ventes-categorie", nom: "Ventes par catégorie", domaine: "Articles", description: "Répartition du CA par catégorie.", source: "ventes", axes: ["categorie"], mesures: ["ca_ttc", "quantite", "marge", "part"], periode: "mois" }),
  M({ id: "ventes-rayon", nom: "Ventes par rayon", domaine: "Articles", description: "CA, quantité et marge par rayon.", source: "ventes", axes: ["rayon"], mesures: ["ca_ttc", "quantite", "marge", "part"], periode: "mois", metiers: ["detail"] }),
  M({ id: "ventes-famille", nom: "Ventes par famille", domaine: "Articles", description: "CA, quantité et marge par famille.", source: "ventes", axes: ["famille"], mesures: ["ca_ttc", "quantite", "marge", "part"], periode: "mois" }),
  M({ id: "ventes-marque", nom: "Ventes par marque", domaine: "Articles", description: "Poids de chaque marque dans les ventes.", source: "ventes", axes: ["marque"], mesures: ["ca_ttc", "quantite", "marge", "part"], periode: "mois", metiers: ["detail"] }),
  M({ id: "ventes-collection", nom: "Ventes par collection", domaine: "Articles", description: "Suivi des collections (saisons).", source: "ventes", axes: ["collection"], mesures: ["ca_ttc", "quantite", "part"], periode: "annee", metiers: ["detail"] }),
  M({ id: "ventes-fournisseur", nom: "Ventes par fournisseur", domaine: "Articles", description: "CA et marge réalisés avec chaque fournisseur.", source: "ventes", axes: ["fournisseur"], mesures: ["ca_ttc", "quantite", "marge", "taux_marque"], periode: "mois" }),
  M({ id: "categorie-mois", nom: "Catégories mois par mois", domaine: "Articles", description: "Tableau croisé catégorie × mois.", source: "ventes", axes: ["categorie", "mois"], mesures: ["ca_ttc"], periode: "12m", graphique: "aucun", tri: "axe" }),
  // Dimensions
  M({ id: "ventes-dim1", nom: "Ventes par taille (dimension 1)", domaine: "Dimensions", description: "Quelles tailles se vendent, pour mieux commander.", source: "ventes", axes: ["dim1"], mesures: ["quantite", "ca_ttc", "part"], periode: "annee", metiers: ["detail"] }),
  M({ id: "ventes-dim2", nom: "Ventes par couleur (dimension 2)", domaine: "Dimensions", description: "Quelles couleurs se vendent.", source: "ventes", axes: ["dim2"], mesures: ["quantite", "ca_ttc", "part"], periode: "annee", metiers: ["detail"] }),
  M({ id: "generique-dim1", nom: "Article générique × taille", domaine: "Dimensions", description: "Répartition des ventes de chaque générique par taille.", source: "ventes", axes: ["generique", "dim1"], mesures: ["quantite"], periode: "annee", graphique: "aucun", tri: "axe", metiers: ["detail"] }),
  // Marges
  M({ id: "marge-article", nom: "Marge par article", domaine: "Marges", description: "Marge HT et taux de marque de chaque article (prix d'achat actuel).", source: "ventes", axes: ["article"], mesures: ["ca_ht", "marge", "taux_marque", "quantite"], periode: "mois", limite: 50 }),
  M({ id: "marge-famille", nom: "Marge par famille", domaine: "Marges", description: "Où se fait la marge.", source: "ventes", axes: ["famille"], mesures: ["ca_ht", "marge", "taux_marque"], periode: "mois" }),
  M({ id: "marge-mois", nom: "Marge mois par mois", domaine: "Marges", description: "Évolution de la marge et du taux de marque.", source: "ventes", axes: ["mois"], mesures: ["ca_ht", "marge", "taux_marque"], periode: "12m" }),
  M({ id: "remises-article", nom: "Remises accordées par article", domaine: "Marges", description: "Les articles les plus remisés.", source: "ventes", axes: ["article"], mesures: ["remises", "ca_ttc"], periode: "mois", limite: 20 }),
  // Clients
  M({ id: "top-clients", nom: "Top 20 des clients", domaine: "Clients", description: "Meilleurs clients en CA, tickets et panier.", source: "ventes", axes: ["client"], mesures: ["ca_ttc", "tickets", "panier"], periode: "12m", limite: 20, modules: ["clients"] }),
  M({ id: "clients-mois", nom: "Clients identifiés mois par mois", domaine: "Clients", description: "CA réalisé avec des clients connus (hors passage).", source: "ventes", axes: ["mois"], mesures: ["ca_ttc", "tickets", "panier"], periode: "12m", filtres: { clientsSeuls: true }, modules: ["clients"] }),
  // Caisse et règlements
  M({ id: "reglements-mode", nom: "Règlements par mode", domaine: "Caisse et règlements", description: "Espèces, carte, chèque… sur la période.", source: "reglements", axes: ["mode"], mesures: ["montant", "nb_reglements"], periode: "mois" }),
  M({ id: "reglements-jour", nom: "Règlements par jour et par mode", domaine: "Caisse et règlements", description: "Tableau croisé jour × mode de règlement.", source: "reglements", axes: ["jour", "mode"], mesures: ["montant"], periode: "mois", graphique: "aucun" }),
  M({ id: "ca-caisse", nom: "CA par caisse", domaine: "Caisse et règlements", description: "Activité de chaque caisse.", source: "ventes", axes: ["caisse"], mesures: ["ca_ttc", "tickets", "panier"], periode: "mois" }),
  M({ id: "tva-taux", nom: "TVA collectée par taux", domaine: "Caisse et règlements", description: "Base HT et TVA par taux, pour la déclaration.", source: "ventes", axes: ["tva"], mesures: ["ca_ht", "tva", "ca_ttc"], periode: "mois_prec" }),
  // Personnel
  M({ id: "ca-vendeur", nom: "CA par vendeur", domaine: "Personnel", description: "CA, tickets et panier moyen de chaque vendeur.", source: "ventes", axes: ["vendeur"], mesures: ["ca_ttc", "tickets", "panier", "remises"], periode: "mois" }),
  M({ id: "vendeur-mois", nom: "Vendeurs mois par mois", domaine: "Personnel", description: "Tableau croisé vendeur × mois.", source: "ventes", axes: ["vendeur", "mois"], mesures: ["ca_ttc"], periode: "12m", graphique: "aucun", tri: "axe" }),
  M({ id: "prestataire", nom: "CA par prestataire", domaine: "Personnel", description: "Activité de chaque prestataire.", source: "ventes", axes: ["prestataire"], mesures: ["ca_ttc", "tickets", "panier"], periode: "mois", metiers: ["services"] }),
  // Restauration
  M({ id: "ca-service", nom: "Ventes par service", domaine: "Restauration", description: "Sur place, à emporter, livraison.", source: "ventes", axes: ["service"], mesures: ["ca_ttc", "tickets", "panier"], periode: "mois", metiers: ["restauration"] }),
  M({ id: "ca-table", nom: "Ventes par table", domaine: "Restauration", description: "CA et panier moyen par table.", source: "ventes", axes: ["table"], mesures: ["ca_ttc", "tickets", "panier"], periode: "mois", metiers: ["restauration"] }),
  // Stock
  M({ id: "stock-famille", nom: "Valeur du stock par famille", domaine: "Stock", description: "Quantité et valeur d'achat du stock actuel.", source: "stock", axes: ["famille"], mesures: ["stock_qte", "valeur_achat", "valeur_vente", "nb_articles"], periode: "jour", modules: ["stock"] }),
  M({ id: "stock-categorie", nom: "Valeur du stock par catégorie", domaine: "Stock", description: "Répartition du stock actuel par catégorie.", source: "stock", axes: ["categorie"], mesures: ["stock_qte", "valeur_achat", "valeur_vente"], periode: "jour", modules: ["stock"] }),
  M({ id: "stock-ruptures", nom: "Ruptures par fournisseur", domaine: "Stock", description: "Articles à zéro ou en négatif, par fournisseur.", source: "stock", axes: ["fournisseur"], mesures: ["ruptures", "nb_articles"], periode: "jour", modules: ["stock"] }),
  // Vente négoce (factures)
  M({ id: "negoce-client", nom: "Ventes négoce par client", domaine: "Vente négoce", description: "CA HT facturé, marge et nombre de factures par client.", source: "negoce", axes: ["client"], mesures: ["rang", "ca_ht", "marge", "taux_marque", "nb_factures", "part"], periode: "annee" }),
  M({ id: "negoce-mois", nom: "Ventes négoce mois par mois", domaine: "Vente négoce", description: "Évolution du CA facturé en négoce.", source: "negoce", axes: ["mois"], mesures: ["ca_ht", "ca_ttc", "marge", "nb_factures"], periode: "12m" }),
  M({ id: "negoce-article", nom: "Ventes négoce par article", domaine: "Vente négoce", description: "Quantités et CA HT facturés par article.", source: "negoce", axes: ["article"], mesures: ["quantite", "ca_ht", "marge", "taux_marque"], periode: "annee", limite: 50 }),
  M({ id: "negoce-famille", nom: "Ventes négoce par famille", domaine: "Vente négoce", description: "Répartition du CA négoce par famille.", source: "negoce", axes: ["famille"], mesures: ["ca_ht", "quantite", "marge", "part"], periode: "annee" }),
  M({ id: "negoce-client-mois", nom: "Clients négoce mois par mois", domaine: "Vente négoce", description: "Tableau croisé client × mois.", source: "negoce", axes: ["client", "mois"], mesures: ["ca_ht"], periode: "12m", graphique: "aucun", tri: "axe" }),
  M({ id: "negoce-tva", nom: "TVA des factures négoce", domaine: "Vente négoce", description: "Base HT et TVA par taux, pour la déclaration.", source: "negoce", axes: ["tva"], mesures: ["ca_ht", "tva", "ca_ttc"], periode: "mois_prec" }),
  // Achats (réceptions fournisseurs)
  M({ id: "achats-fournisseur", nom: "Achats par fournisseur", domaine: "Achats", description: "Montant et quantités reçus de chaque fournisseur.", source: "achats", axes: ["fournisseur"], mesures: ["rang", "montant_achat", "qte_achat", "nb_receptions", "part_achat"], periode: "annee", modules: ["stock"] }),
  M({ id: "achats-mois", nom: "Achats mois par mois", domaine: "Achats", description: "Évolution des achats reçus sur 12 mois.", source: "achats", axes: ["mois"], mesures: ["montant_achat", "qte_achat", "nb_receptions"], periode: "12m", modules: ["stock"] }),
  M({ id: "achats-article", nom: "Achats par article", domaine: "Achats", description: "Quantités achetées et prix d'achat moyen de chaque article.", source: "achats", axes: ["article"], mesures: ["montant_achat", "qte_achat", "prix_moyen_achat"], periode: "annee", limite: 50, modules: ["stock"] }),
  M({ id: "achats-famille", nom: "Achats par famille", domaine: "Achats", description: "Répartition des achats par famille.", source: "achats", axes: ["famille"], mesures: ["montant_achat", "qte_achat", "part_achat"], periode: "annee", modules: ["stock"] }),
  M({ id: "achats-fournisseur-mois", nom: "Fournisseurs mois par mois", domaine: "Achats", description: "Tableau croisé fournisseur × mois.", source: "achats", axes: ["fournisseur", "mois"], mesures: ["montant_achat"], periode: "12m", graphique: "aucun", tri: "axe", modules: ["stock"] }),
  M({ id: "achats-dim1", nom: "Achats par taille (dimension 1)", domaine: "Achats", description: "Quantités achetées par taille.", source: "achats", axes: ["dim1"], mesures: ["qte_achat", "montant_achat"], periode: "annee", modules: ["stock"], metiers: ["detail"] }),
  M({ id: "stock-dim1", nom: "Stock par taille (dimension 1)", domaine: "Stock", description: "Quantités en stock par taille.", source: "stock", axes: ["dim1"], mesures: ["stock_qte", "valeur_achat"], periode: "jour", modules: ["stock"], metiers: ["detail"] }),
];

export const DOMAINES = ["Ventes", "Palmarès", "Panier moyen", "Articles", "Dimensions", "Marges", "Clients", "Caisse et règlements", "Personnel", "Restauration", "Stock", "Achats", "Vente négoce"];

export function modelesPour(metier: string, modules: Record<string, boolean>): Modele[] {
  return MODELES.filter((m) => (!m.metiers || m.metiers.includes(metier)) && (!m.modules || m.modules.every((k) => modules[k])));
}

/** Lit les réglages d'une analyse depuis l'adresse (?axe1=…&mesures=…), en partant d'un modèle. */
export function modeleDepuis(base: Modele, sp: Record<string, string | undefined>): Modele {
  const src = base.source;
  const okAxe = (k?: string) => !!k && AXES.some((a) => a.key === k && a.sources.includes(src));
  const axes = sp.axe1 !== undefined ? [sp.axe1, sp.axe2].filter((k): k is string => okAxe(k)) : base.axes;
  const mes = sp.mesures !== undefined ? sp.mesures.split(",").filter((k) => MESURES.some((m) => m.key === k && m.sources.includes(src))) : base.mesures;
  const f: Filtres = { ...base.filtres };
  for (const k of ["caisse", "vendeur", "categorie", "rayon", "famille", "marque", "mode", "etab"] as const) if (sp[k] !== undefined) f[k] = sp[k] || undefined;
  return {
    ...base,
    axes: axes.length ? axes.slice(0, 2) : base.axes,
    mesures: mes.length ? mes : base.mesures,
    periode: sp.periode && PERIODES[sp.periode] ? sp.periode : base.periode,
    tri: sp.tri ?? base.tri,
    sens: sp.sens === "asc" ? "asc" : sp.sens === "desc" ? "desc" : base.sens,
    limite: sp.limite !== undefined ? Math.max(0, Math.min(1000, Number(sp.limite) || 0)) : base.limite,
    graphique: sp.graphique && GRAPHIQUES[sp.graphique] ? sp.graphique : base.graphique,
    filtres: f,
  };
}

/** Paramètres d'adresse → réglages (les mesures cochées arrivent en plusieurs « m »). */
export function lireConfig(sp: Record<string, string | string[] | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(sp)) if (v !== undefined && k !== "m") out[k] = Array.isArray(v) ? v[0] : v;
  if (sp.applique) out.mesures = ([] as string[]).concat(sp.m ?? []).join(",");
  return out;
}

export function formatMesure(v: number | undefined, d: MesureDef) {
  const x = v ?? 0;
  if (d.format === "eur") return (x / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
  if (d.format === "pct") return `${x.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;
  return x.toLocaleString("fr-FR", { maximumFractionDigits: 2 });
}
