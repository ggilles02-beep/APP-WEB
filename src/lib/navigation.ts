// Organisation des menus du back-office : 5 modules, chacun avec des sections repliables.
import type { TenantSettings } from "./metiers";
import { PARENT_RUBRIQUE, SOCIETE_BASE, SOCIETE_TREE, socBool } from "./societe";
import type { Droits } from "./droits";

/** Une rubrique du menu ; avec children, c'est un dossier repliable (arbre des paramètres société). */
export type NavItem = { label: string; href: string; icon: string; soon?: boolean; children?: NavItem[] };

/** Toutes les rubriques d'une liste, dossiers dépliés. */
export function flatItems(items: NavItem[]): NavItem[] {
  return items.flatMap((i) => (i.children ? flatItems(i.children) : [i]));
}

/** Rubrique prévue mais pas encore disponible : affichée dans le menu avec la mention « à venir ». */
const soon = (label: string, icon: string): NavItem => ({ label, href: `#a-venir-${label}`, icon, soon: true });
export type NavSection = { title: string; icon: string; items: NavItem[]; flat?: boolean /* rubriques affichées sans intitulé de section */ };
export type NavModule = { key: string; label: string; icon: string; color: string; description: string; home: string; sections: NavSection[]; managerOnly?: boolean };

/** Rubriques de l'arbre société affichées dans Data plutôt que dans Paramètres (une seule place par rubrique). */
const DANS_DATA = new Set(["import", "export", "fournisseurs", "listes-articles", "etablissements"]);
/** Rubriques d'Administration affichées dans Paramètres › Articles (GYL 10 déc.). */
const DANS_ARTICLES = new Set(["dimensions", "masques"]);

/** Modules ouverts sur un poste de front office (caisse) : ouverture/fermeture de journée, fonds, ventes et réglages. */
export const MODULES_FRONT_OFFICE = new Set(["encaissement", "parametres"]);

/** Module auquel appartient une adresse (rubrique dont l'adresse est le plus long préfixe), ou null. */
export function moduleDuChemin(modules: NavModule[], path: string): string | null {
  const m = path.match(/^\/app\/module\/([^/?#]+)/);
  if (m) return m[1];
  let best: { key: string; n: number } | null = null;
  for (const mod of modules) for (const sec of mod.sections) for (const it of flatItems(sec.items)) {
    if (it.soon || !it.href) continue;
    const h = it.href.split("?")[0];
    if ((path === h || path.startsWith(h + "/")) && (!best || h.length > best.n)) best = { key: mod.key, n: h.length };
  }
  return best?.key ?? null;
}

export function freeFieldsLabel(metier: string) {
  if (metier === "restauration") return "Modifier table / service";
  if (metier === "services") return "Modifier le prestataire";
  return "Modifier les infos du ticket";
}

/** Modules et rubriques ; avec des droits (utilisateur non gérant), seules les rubriques autorisées restent. null = tout. */
/** Menus sans les rubriques « à venir » (audit : un client croirait le logiciel inachevé). Le catalogue des droits (d = null) les garde. */
export function buildModules(metier: string, settings: TenantSettings, d: Droits | null, opts: { requetesSql?: boolean; frontOffice?: boolean; proprietaire?: boolean } = {}): NavModule[] {
  const mods = buildModulesComplet(metier, settings, d, opts);
  if (!d) return mods;
  const sans = (items: NavItem[]): NavItem[] => items.flatMap((i) => (i.soon ? [] : i.children ? (() => { const c = sans(i.children); return c.length ? [{ ...i, children: c }] : []; })() : [i]));
  return mods
    .map((mod) => ({ ...mod, sections: mod.sections.map((sec) => ({ ...sec, items: sans(sec.items) })).filter((sec) => sec.items.length > 0) }))
    .filter((mod) => mod.sections.length > 0);
}

function buildModulesComplet(metier: string, settings: TenantSettings, d: Droits | null, opts: { requetesSql?: boolean; frontOffice?: boolean; proprietaire?: boolean } = {}): NavModule[] {
  const m = settings.modules;
  // Restauration et services : Stock allégé (pas de prix de vente par article, stock local ni facturation des transferts, qui sont propres au commerce de détail).
  const detailStock = metier !== "restauration" && metier !== "services";
  const modules: NavModule[] = [
    {
      key: "encaissement",
      label: "Encaissement",
      icon: "caisse",
      color: "#4f46e5",
      description: "Vendre, consulter les tickets, clôturer la journée",
      home: "/app/module/encaissement",
      sections: [
        {
          title: "Ventes",
          icon: "ticket",
          items: [
            { label: "Nouvelle vente", href: "/app/caisse", icon: "caisse" },
            ...(m.salle ? [{ label: "Plan de salle (tables)", href: "/app/caisse/salle", icon: "salle" }] : []),
            ...(m.mobilite && metier === "restauration" ? [{ label: "Mobilité : commande tablette", href: "/app/mobilite", icon: "salle" }, { label: "Mobilité : écran cuisine et bar", href: "/app/mobilite/cuisine", icon: "liste" }] : []),
            ...(m.mobilite && metier !== "restauration" && metier !== "services" ? [{ label: "Mobilité : commandes chez le client", href: "/app/mobilite", icon: "liste" }] : []),
            ...(m.planning ? [{ label: "Planning des rendez-vous", href: "/app/caisse/planning", icon: "planning" }] : []),
            { label: "Tickets", href: "/app/ventes", icon: "ticket" },
            { label: "Devis", href: "/app/ventes/devis", icon: "liste" },
            { label: "Garanties", href: "/app/ventes/garanties", icon: "articles" },
            { label: "Lignes de tickets", href: "/app/ventes/lignes", icon: "lignes" },
            { label: "Articles vendus", href: "/app/ventes/articles", icon: "articles" },
          ],
        },
        {
          title: "Corrections",
          icon: "editer",
          items: [
            { label: "Annuler un ticket", href: "/app/ventes/modifier?action=annulation", icon: "annuler" },
            ...(m.clients ? [{ label: "Rattacher un client", href: "/app/ventes/modifier?action=client", icon: "client" }] : []),
            { label: "Changer le vendeur", href: "/app/ventes/modifier?action=vendeur", icon: "vendeur" },
            { label: freeFieldsLabel(metier), href: "/app/ventes/modifier?action=libres", icon: "editer" },
            { label: "Corriger un règlement", href: "/app/ventes/modifier?action=reglement", icon: "modifier" },
          ],
        },
        {
          title: "Journée",
          icon: "journee",
          items: [
            { label: "Ouverture de journée", href: "/app/journee/ouverture", icon: "journee" },
            { label: "Fermeture de journée", href: "/app/journee/fermeture", icon: "cloture" },
            { label: "Historique des journées", href: "/app/journee/historique", icon: "liste" },
            { label: "Clôtures Z", href: "/app/cloture", icon: "cloture" },
            ...(metier !== "detail" ? [{ label: "Pourboires", href: "/app/journee/pourboires", icon: "liste" }] : []),
          ],
        },
        {
          title: "Règlements",
          icon: "reglements",
          items: [{ label: "Liste des règlements", href: "/app/encaissements", icon: "reglements" }],
        },
        {
          title: "Éditions",
          icon: "editions",
          items: [
            { label: "Export des règlements", href: "/app/encaissements-export", icon: "export" },
            { label: "Export des articles vendus", href: "/app/ventes/articles-export", icon: "export" },
          ],
        },
      ],
    },
    {
      key: "gestion",
      label: "Gestion",
      icon: "gestion",
      color: "#0891b2",
      description: "Achats, vente détail et vente négoce",
      home: "/app/module/gestion",
      sections: [
        // Organisation demandée par GYL (8 déc.) : Achat, Vente négoce, Stock, Inventaires.
        {
          title: "Achat",
          icon: "achats",
          items: [
            { label: "Saisie", href: "/app/achats/saisie", icon: "nouveau" },
            { label: "Consultation", href: "/app/achats/consultation", icon: "liste" },
            { label: "Modification", href: "/app/achats/modification", icon: "modifier" },
            { label: "Duplication", href: "/app/achats/duplication", icon: "document" },
            { label: "Génération", href: "/app/achats/generation", icon: "achats" },
            { label: "Traitements", href: "/app/achats/traitements", icon: "mouvements" },
            { label: "Analyses", href: "/app/achats/analyses", icon: "dashboard" },
            { label: "Tarifs articles", href: "/app/achats/tarifs", icon: "tarifs" },
            {
              label: "Éditions",
              href: "#dossier-editions-achat",
              icon: "fiche",
              children: [
                { label: "Pièces d'achat et journaux", href: "/app/achats/editions", icon: "fiche" },
                { label: "Étiquettes", href: "/app/articles/etiquettes?depuis=achat", icon: "tarifs" },
              ],
            },
          ],
        },
        // GYL 10 déc. : rubrique Vente détail (ventes en caisse) entre Achat et Vente négoce. La saisie reste au front office.
        {
          title: "Vente détail",
          icon: "caisse",
          items: [
            ...(settings.company?.encaissementBackOffice === true ? [{ label: "Saisie", href: "/app/caisse", icon: "nouveau" }] : []),
            { label: "Consultation", href: "/app/ventes", icon: "liste" },
            { label: "Consultation des devis", href: "/app/ventes/devis", icon: "liste" },
            { label: "Réservations", href: "/app/ventes/reservations", icon: "liste" },
            { label: "Garanties", href: "/app/ventes/garanties", icon: "articles" },
            { label: "Lignes de tickets", href: "/app/ventes/lignes", icon: "lignes" },
            { label: "Articles vendus", href: "/app/ventes/articles", icon: "articles" },
            {
              label: "Modification",
              href: "#dossier-modification-vd",
              icon: "modifier",
              children: [
                { label: "Annuler un ticket", href: "/app/ventes/modifier?action=annulation", icon: "annuler" },
                ...(m.clients ? [{ label: "Rattacher un client", href: "/app/ventes/modifier?action=client", icon: "client" }] : []),
                { label: "Changer le vendeur", href: "/app/ventes/modifier?action=vendeur", icon: "vendeur" },
                { label: freeFieldsLabel(metier), href: "/app/ventes/modifier?action=libres", icon: "editer" },
                { label: "Corriger un règlement", href: "/app/ventes/modifier?action=reglement", icon: "modifier" },
              ],
            },
            { label: "Règlements", href: "/app/encaissements", icon: "reglements" },
            {
              label: "Journées et clôtures",
              href: "#dossier-journees-vd",
              icon: "journee",
              children: [
                { label: "Historique des journées", href: "/app/journee/historique", icon: "liste" },
                { label: "Clôtures Z", href: "/app/cloture", icon: "cloture" },
              ],
            },
            {
              label: "Promotions",
              href: "#dossier-promotions-vd",
              icon: "tarifs",
              children: [
                { label: "Saisir une promotion", href: "/app/ventes/promotions/saisie", icon: "nouveau" },
                { label: "Promotions en cours", href: "/app/ventes/promotions", icon: "liste" },
                { label: "Modifier une promotion", href: "/app/ventes/promotions/modification", icon: "modifier" },
              ],
            },
            {
              label: "Analyses",
              href: "#dossier-analyses-vd",
              icon: "dashboard",
              children: [
                { label: "Tableau de bord", href: "/app/tableau-de-bord", icon: "dashboard" },
                { label: "Ventes en promotion", href: "/app/ventes/promotions/analyse", icon: "tarifs" },
                { label: "Ventes par vendeur", href: "/app/statistiques/analyse?modele=ca-vendeur", icon: "vendeur" },
                { label: "Ventes par famille", href: "/app/statistiques/analyse?modele=ventes-famille", icon: "liste" },
                { label: "Marges", href: "/app/statistiques/analyse?modele=marge-famille", icon: "valorisation" },
              ],
            },
            {
              label: "Éditions",
              href: "#dossier-editions-vd",
              icon: "fiche",
              children: [
                { label: "Export des règlements", href: "/app/encaissements-export", icon: "export" },
                { label: "Export des articles vendus", href: "/app/ventes/articles-export", icon: "export" },
              ],
            },
          ],
        },
        {
          title: "Vente négoce",
          icon: "ventes",
          items: [
            { label: "Saisie", href: "/app/negoce/saisie", icon: "nouveau" },
            { label: "Consultation", href: "/app/negoce/consultation", icon: "liste" },
            { label: "Garanties", href: "/app/negoce/garanties", icon: "articles" },
            { label: "Modification", href: "/app/negoce/modification", icon: "modifier" },
            { label: "Génération", href: "/app/negoce/generation", icon: "achats" },
            { label: "Abonnements", href: "/app/negoce/abonnements", icon: "fidelite" },
            { label: "Relances", href: "/app/negoce/relances", icon: "journee" },
            ...(socBool(settings, "logistique", "actif") ? [{ label: "Expéditions", href: "/app/negoce/expeditions", icon: "stock" }] : []),
            { label: "Analyses", href: "/app/negoce/analyses", icon: "dashboard" },
          ],
        },
      ],
    },
    // GYL 12 déc. : module CRM à part (réglages dans Administration › Gestion commerciale › CRM).
    ...(socBool(settings, "crm", "actif")
      ? [{
          key: "crm",
          label: "CRM",
          icon: "prospects",
          color: "#0d9488",
          description: "Contacts, fiche 360, pipeline, tâches et relances",
          home: "/app/module/crm",
          sections: [
            {
              title: "CRM",
              icon: "prospects",
              flat: true,
              items: [
                { label: "Tableau de bord", href: "/app/crm", icon: "dashboard" },
                { label: "Contacts", href: "/app/crm/contacts", icon: "clients" },
                { label: "Pipeline", href: "/app/crm/pipeline", icon: "ventes" },
                { label: "Tâches et rappels", href: "/app/crm/taches", icon: "journee" },
                { label: "Relances", href: "/app/crm/relances", icon: "fidelite" },
              ],
            },
          ],
        }]
      : []),
    // Module Stock (GYL, 8 déc.) : tout ce qui concerne le stock, sorti de Gestion et de Statistics.
    ...(m.stock
      ? [{
          key: "stock",
          label: "Stock",
          icon: "stock",
          color: "#d97706",
          description: "Disponibles, mouvements exceptionnels, transferts, inventaires et réassort",
          home: "/app/module/stock",
          sections: [
            // Écran de saisie unique (GYL, 9 déc.) : choix du type de pièce + grille prête.
            {
              title: "Disponibles",
              icon: "stock",
              items: [
                { label: "Disponible article", href: "/app/stock", icon: "stock" },
                { label: "Disponible par établissement", href: "/app/stock/etablissements", icon: "etablissement" },
                { label: "Flash article (stock)", href: "/app/stock/flash", icon: "fiche" },
                ...(detailStock ? [{ label: "Flash article (prix de vente)", href: "/app/stock/flash-prix", icon: "tarifs" }, { label: "Stock local", href: "/app/stock/local", icon: "etablissement" }] : []),
                ...(m.series ? [{ label: "Numéros de série", href: "/app/stock/series", icon: "liste" }] : [soon("Numéros de série", "liste")]),
                ...(metier !== "services" ? [{ label: "Dates de péremption", href: "/app/stock/dlc", icon: "liste" }] : []),
              ],
            },
            ...(m.recettes ? [{ title: "Production", icon: "stock", items: [{ label: "Ordres de fabrication", href: "/app/stock/fabrication", icon: "liste" }] }] : []),
            ...(m.recettes ? [{ title: "Traiteur", icon: "stock", items: [{ label: "Événements", href: "/app/stock/traiteur", icon: "liste" }] }] : []),
            // Rubrique Mouvements retirée (GYL 10 déc.) : les mouvements exceptionnels suffisent ; les lignes restent ouvertes depuis leur liste.
            {
              title: "Mouvements exceptionnels",
              icon: "demarque",
              items: [
                { label: "Saisir un mouvement exceptionnel", href: "/app/stock/exceptionnels", icon: "nouveau" },
                { label: "Liste des mouvements exceptionnels", href: "/app/stock/exceptionnels?liste=1", icon: "liste" },
              ],
            },
            ...(metier === "services" ? [] : [{
              title: "Transferts",
              icon: "modifier",
              items: [
                { label: "Nouveau transfert", href: "/app/stock/transferts/fiche", icon: "nouveau" },
                { label: "Créer une demande de transfert", href: "/app/stock/transferts/demande", icon: "nouveau" },
                { label: "Demandes de transfert reçues", href: "/app/stock/transferts?vue=demandes", icon: "liste" },
                { label: "Transferts émis", href: "/app/stock/transferts?vue=emis", icon: "liste" },
                { label: "Transferts reçus", href: "/app/stock/transferts?vue=recus", icon: "liste" },
                { label: "Tous les transferts", href: "/app/stock/transferts", icon: "liste" },
                ...(detailStock ? [{ label: "Facturation des transferts", href: "/app/stock/transferts/facturation", icon: "liste" }, { label: "Prix de cession des transferts", href: "/app/stock/transferts/prix", icon: "tarifs" }] : []),
              ],
            }]),
            { title: "Inventaires", icon: "liste", items: [{ label: "Inventaires", href: "/app/stock/inventaires", icon: "liste" }, { label: "Éditions", href: "/app/stock/inventaires/editions", icon: "liste" }] },
            { title: "Éditions", icon: "liste", items: [{ label: "Éditions de stock", href: "/app/stock/editions", icon: "liste" }] },
            { title: "Réassortiment", icon: "achats", items: [{ label: "Propositions de réassort", href: "/app/stock/reassort", icon: "achats" }] },
          ],
        } as NavModule]
      : []),
    {
      // Remplace l'ancien module Collaborateurs (demande GYL, 8 déc.) : vendeurs et droits sont dans Paramètres.
      key: "statistiques",
      label: "Statistiques",
      icon: "stats",
      color: "#16a34a",
      description: "Chiffres de ventes, clients et stock",
      home: "/app/module/statistiques",
      sections: [
        {
          title: "Analyses",
          icon: "stats",
          items: [
            { label: "Catalogue des analyses", href: "/app/statistiques", icon: "stats" },
          ],
        },
        {
          // Prévisionnel (GYL, 9 déc.) : comparatif objectifs / réalisé ; le paramétrage est dans Paramètres.
          title: "Prévisionnel",
          icon: "dashboard",
          items: [
            { label: "Tableau de bord prévisionnel", href: "/app/statistiques/previsionnel", icon: "dashboard" },
            { label: "Résultat et point mort", href: "/app/statistiques/previsionnel/resultat", icon: "valorisation" },
            { label: "Trésorerie prévisionnelle", href: "/app/statistiques/previsionnel/tresorerie", icon: "reglements" },
            { label: "Familles, vendeurs, semaines", href: "/app/statistiques/previsionnel/details", icon: "liste" },
            { label: "Comparaison des scénarios", href: "/app/statistiques/previsionnel/scenarios", icon: "stats" },
            { label: "Besoins de réassort", href: "/app/statistiques/previsionnel/reassort", icon: "achats" },
          ],
        },
        {
          title: "Ventes",
          icon: "ventes",
          items: [
            { label: "Évolution sur 12 mois", href: "/app/statistiques/analyse?modele=ca-mois", icon: "ventes" },
          ],
        },
        ...(m.clients
          ? [{
              title: "Clients",
              icon: "clients",
              items: [
                { label: "Tableau de bord clients", href: "/app/clients/tableau", icon: "dashboard" },
                { label: "Articles achetés", href: "/app/clients/articles", icon: "achats" },
              ],
            }]
          : []),
        // Tableaux de bord du stock, sortis du module Stock (GYL, 8 déc.).
        ...(m.stock
          ? [{
              title: "Stock",
              icon: "stock",
              items: [
                { label: "Tableau de bord du stock", href: "/app/stock/tableau", icon: "dashboard" },
                { label: "Tableau de bord par article", href: "/app/stock/par-article", icon: "dashboard" },
                { label: "Valorisation du stock", href: "/app/stock/valorisation", icon: "valorisation" },
                { label: "Âge du stock", href: "/app/stock/age", icon: "dashboard" },
                soon("Tableau de bord à la dimension", "dashboard"),
                soon("Tableau de bord des mouvements internes", "dashboard"),
                soon("Tableau de bord avancé", "dashboard"),
              ],
            }]
          : []),
      ],
    },
    // Data regroupe aussi les clients (module Clients fondu dans Data, GYL 8 déc.).
    ...(m.data || m.clients
      ? [{
          key: "data",
          label: "Data",
          icon: "data",
          color: "#0891b2",
          description: "Articles, clients, fournisseurs, import et export",
          home: "/app/module/data",
          managerOnly: true,
          sections: [
            ...(m.data ? [
            {
              title: "Articles",
              icon: "articles",
              items: [
                { label: "Articles", href: "/app/articles", icon: "articles" },
                { label: "Nouvel article", href: "/app/articles/fiche", icon: "nouveau" },
                { label: "Étiquettes", href: "/app/articles/etiquettes", icon: "tarifs" },
                { label: "Prestations", href: "/app/articles/prestations", icon: "planning" },
                { label: "Nature de travail article", href: `${SOCIETE_BASE}/listes-articles`, icon: "liste" },
                { label: "Modification en série des articles", href: "/app/articles/serie", icon: "editer" },
                { label: "Suppression en série", href: "/app/articles/suppression", icon: "annuler" },
                { label: "Référencement", href: "/app/articles/referencement", icon: "fiche" },
                ...(m.recettes ? [{ label: "Fiches techniques", href: "/app/articles/recettes", icon: "liste" }] : []),
              ],
            },
            ] : []),
            ...(m.clients
              ? [{
                  title: "Clients",
                  icon: "clients",
                  items: [
                    { label: "Fichier clients", href: "/app/clients", icon: "clients" },
                    { label: "Prospects", href: "/app/clients?statut=prospect", icon: "prospects" },
                    { label: "Nouveau client", href: "/app/clients/fiche", icon: "nouveau" },
                    { label: "Carte de fidélité", href: "/app/clients/fidelite", icon: "fidelite" },
                    { label: "Doublons", href: "/app/clients/doublons", icon: "clients" },
                    { label: "Fusion de clients", href: "/app/clients/fusion", icon: "clients" },
                  ],
                }]
              : []),
            ...(m.data ? [
            // GYL (8 déc.) : Fournisseurs, Établissements et Commerciaux sont des rubriques comme Clients et Articles.
            {
              title: "Fournisseurs",
              icon: "achats",
              items: [
                { label: "Fichier fournisseurs", href: "/app/data/fournisseurs", icon: "achats" },
                { label: "Nouveau fournisseur", href: "/app/data/fournisseurs/fiche", icon: "nouveau" },
              ],
            },
            {
              title: "Établissements",
              icon: "etablissement",
              items: [
                { label: "Fichier des établissements", href: "/app/data/etablissements", icon: "etablissement" },
                { label: "Nouvel établissement", href: "/app/data/etablissements/fiche", icon: "nouveau" },
              ],
            },
            {
              title: "Commerciaux",
              icon: "vendeur",
              items: [
                { label: "Fichier des commerciaux", href: "/app/data/commerciaux", icon: "vendeur" },
                { label: "Nouveau commercial", href: "/app/data/commerciaux/fiche", icon: "nouveau" },
              ],
            },
            {
              title: "Import et export",
              icon: "import",
              items: [
                { label: "Import articles, clients, fournisseurs", href: `${SOCIETE_BASE}/import`, icon: "import" },
                { label: "Export de données", href: `${SOCIETE_BASE}/export`, icon: "export" },
              ],
            },
            ] : []),
          ],
        } as NavModule]
      : []),
    {
      key: "parametres",
      label: "Paramètres",
      icon: "parametres",
      color: "#64748b",
      description: "Établissement, caisses, paiements, ticket",
      home: "/app/module/parametres",
      managerOnly: true,
      sections: [
        {
          title: "Caisses",
          icon: "caisse",
          items: [
            { label: "Caisses", href: "/app/parametres/caisses", icon: "postes" },
            { label: "Messages du jour", href: "/app/parametres/messages", icon: "document" },
            ...(m.salle || m.planning ? [{ label: m.salle && m.planning ? "Tables et planning" : m.salle ? "Plan de salle" : "Planning", href: "/app/parametres/salles", icon: m.salle ? "salle" : "planning" }] : []),
            { label: "Catégories d'articles", href: "/app/parametres/categories", icon: "tarifs" },
            soon("Modification en série", "editer"),
            soon("Libération des caisses", "annuler"),
            { label: "Poste de travail", href: "/app/parametres/postes", icon: "postes" },
            soon("Badges", "fiche"),
            soon("Empreintes digitales", "fiche"),
            { label: "Modes de paiement", href: "/app/parametres/modes-paiement", icon: "reglements" },
            { label: "Opérations de caisse", href: "/app/parametres/operations-caisse", icon: "especes" },
            { label: "Choix des modules", href: "/app/parametres", icon: "reglements" },
            { label: "Motifs de mouvements", href: "/app/parametres/demarque", icon: "demarque" },
            { label: "Pièces et billets", href: "/app/parametres/especes", icon: "especes" },
            { label: "Devises", href: "/app/parametres/devises", icon: "billet" },
            { label: "Taux de devises", href: "/app/parametres/devises/taux", icon: "valorisation" },
            soon("Table de correspondance", "liste"),
            soon("Détaxes", "document"),
          ],
        },

        // GYL 10 déc. : rayons, familles, sous-familles, saisons et dimensions des articles.
        {
          title: "Articles",
          icon: "articles",
          items: [
            { label: "Rayons", href: "/app/parametres/articles/rayons", icon: "liste" },
            { label: "Familles", href: "/app/parametres/articles/familles", icon: "liste" },
            { label: "Sous-familles", href: "/app/parametres/articles/sous-familles", icon: "liste" },
            { label: "Saisons", href: "/app/parametres/articles/saisons", icon: "liste" },
            {
              label: "Dimension article",
              href: "#dossier-dimension-article",
              icon: "liste",
              children: [
                { label: "Grille de dimension", href: `${SOCIETE_BASE}/dimensions`, icon: "liste" },
                { label: "Masque de dimension", href: `${SOCIETE_BASE}/masques`, icon: "liste" },
              ],
            },
          ],
        },

        // GYL 10 déc. : promotions et conditions commerciales (niveau C).
        {
          title: "Commercial",
          icon: "tarifs",
          items: [
            { label: "Promotions", href: "/app/parametres/promotions", icon: "tarifs" },
            { label: "Conditions commerciales", href: "/app/parametres/conditions", icon: "tarifs" },
          ],
        },
        {
          title: "Prévisionnel",
          icon: "dashboard",
          items: [
            { label: "Objectifs", href: "/app/parametres/previsionnel", icon: "dashboard" },
            { label: "Charges prévues", href: "/app/parametres/previsionnel/charges", icon: "valorisation" },
            { label: "Charges réelles (suivi)", href: "/app/parametres/previsionnel/charges-reelles", icon: "reglements" },
            { label: "Scénarios et réglages", href: "/app/parametres/previsionnel/reglages", icon: "parametres" },
          ],
        },
        {
          title: "Documents",
          icon: "document",
          items: [
            { label: "Modèles d'édition", href: "/app/parametres/documents", icon: "document" },
            { label: "Modèles d'étiquettes", href: "/app/parametres/etiquettes", icon: "tarifs" },
            { label: "Modèle de ticket", href: "/app/parametres/ticket", icon: "modele" },
            { label: "Natures de pièces", href: "/app/parametres/natures", icon: "liste" },
          ],
        },
        { title: "Traitements", icon: "general", items: [soon("Traitements de fin de période", "journee"), ...(settings.company?.espaceDemo === true ? [{ label: "Base de test", href: "/app/parametres/base-test", icon: "liste" }] : [])] },
        // GYL 10 déc. : requêtes SQL dans Paramètres › Assistance, réservées au compte habilité sur le serveur.
        { title: "Assistance", icon: "general", items: [soon("Aide et contact", "document"), ...(opts.requetesSql ? [{ label: "Requêtes SQL", href: "/app/parametres/requetes", icon: "liste" }] : [])] },
      ],
    },
    // GYL 11 déc. : module Administration à part (arbre « Paramètres société », caisses connectées, sauvegardes, restauration).
    {
      key: "administration",
      label: "Administration",
      icon: "general",
      color: "#475569",
      description: "Société, droits, caisses connectées, sauvegardes",
      home: "/app/module/administration",
      managerOnly: true,
      sections: [
        {
          title: "Administration",
          icon: "general",
          flat: true,
          items: [
            // Doublons retirés (GYL, 8 déc.) : import et export sont dans Data.
            ...SOCIETE_TREE.map((g) => ({
            label: g.label,
            icon: g.icon,
            href: `#dossier-${g.key}`,
            children: g.items.filter((r) => !DANS_DATA.has(r.slug) && !DANS_ARTICLES.has(r.slug) && !PARENT_RUBRIQUE[r.slug]).map((r) => (r.kind === "soon" ? soon(r.label, r.icon) : { label: r.label, icon: r.icon, href: `${SOCIETE_BASE}/${r.slug}` })),
          })),
            { label: "Caisses connectées", href: "/app/parametres/caisses-connectees", icon: "caisse" },
            { label: "Sauvegardes", href: "/app/parametres/sauvegardes", icon: "export" },
            { label: "Restauration", href: "/app/parametres/restauration", icon: "restauration" },
            { label: "Clôtures mensuelles et annuelles", href: "/app/parametres/clotures-periodiques", icon: "periode" },
            { label: "Contrôle d'intégrité", href: "/app/parametres/integrite", icon: "integrite" },
            { label: "Sécurité du compte", href: "/app/parametres/securite", icon: "securite" },
            { label: "Tables de la base", href: "/app/parametres/tables", icon: "liste" },
            ...(d === null || opts.proprietaire ? [{ label: "Maintenance de la base", href: "/app/parametres/maintenance", icon: "maintenance" }] : []),
          ],
        },
      ],
    },
  ];
  // Le back office n'affiche pas l'Encaissement (vente = front office sur les caisses), sauf option de test.
  // Le catalogue des droits (d = null) le garde : ses droits servent au front office.
  // Front office (poste lié à une caisse, GYL 11 déc.) : Encaissement et Paramètres seulement.
  let foStock: NavModule | null = null;
  if (opts.frontOffice) {
    for (let i = modules.length - 1; i >= 0; i--) if (!MODULES_FRONT_OFFICE.has(modules[i].key)) modules.splice(i, 1);
    // Module Stock des caisses (GYL 15 déc.) : demande de transfert, suivi, disponible du magasin et du magasin central, sans aucun prix d'achat. Droits par action, pas par rubrique.
    const peutDemander = !d || d.gerant || d.action("demandeTransfert");
    if (socBool(settings, "stock", "frontOffice")) {
      const items: NavItem[] = [{ label: "Disponible magasin et central", href: "/app/stock/magasin", icon: "stock" }];
      if (peutDemander) items.push({ label: "Demande de transfert", href: "/app/stock/transferts/demande", icon: "nouveau" }, { label: "Mes demandes", href: "/app/stock/magasin/demandes", icon: "liste" });
      if (!d || d.gerant || d.action("inventaireCaisse")) items.push({ label: "Inventaires", href: "/app/stock/magasin/inventaires", icon: "liste" });
      foStock = { key: "stock", label: "Stock", icon: "stock", color: "#d97706", description: "Disponible magasin et central, demandes de transfert", home: "/app/module/stock", sections: [{ title: "Stock", icon: "stock", items }] } as NavModule;
    }
  } else if (d && settings.company?.encaissementBackOffice !== true) modules.splice(modules.findIndex((x) => x.key === "encaissement"), 1);
  const avecFo = (l: NavModule[]) => { if (!foStock) return l; const k = l.findIndex((x) => x.key === "parametres"); const r = [...l]; r.splice(k < 0 ? r.length : k, 0, foStock); return r; };
  if (!d || d.gerant) return avecFo(modules);
  const garde = (mk: string, items: NavItem[]): NavItem[] =>
    items.flatMap((i) => {
      if (i.children) { const c = garde(mk, i.children); return c.some((x) => !x.soon) ? [{ ...i, children: c }] : []; }
      if (i.soon) return [i];
      if (!d.action("cloture") && (i.href === "/app/cloture" || i.href === "/app/journee/fermeture")) return [];
      if (i.href.startsWith("/app/ventes/modifier") && !(i.href.endsWith("=annulation") ? d.action("annulation") : d.action("corrections"))) return [];
      return d.rubrique(mk, i.href) === "aucun" ? [] : [i];
    });
  return avecFo(modules
    .map((mod) => ({
      ...mod,
      sections: mod.sections
        .filter((sec) => sec.title !== "Corrections" || d.action("corrections") || d.action("annulation"))
        .map((sec) => ({ ...sec, items: garde(mod.key, sec.items) }))
        .filter((sec) => flatItems(sec.items).some((i) => !i.soon)),
    }))
    .filter((mod) => mod.sections.length > 0));
}

/** Retrouve le module d'une page à partir de son adresse. */
export function moduleForPath(path: string): string {
  const mm = path.match(/^\/app\/module\/([a-z]+)/);
  if (mm) return mm[1];
  if (path.startsWith("/app/stock/commandes") || path.startsWith("/app/stock/receptions")) return "gestion";
  if (["/app/stock/tableau", "/app/stock/par-article", "/app/stock/valorisation", "/app/stock/age"].some((x) => path.startsWith(x))) return "statistiques";
  if (path.startsWith("/app/stock")) return "stock";
  if (path.startsWith("/app/ventes/promotions")) return "gestion";
  if (path.startsWith("/app/tableau-de-bord") || path.startsWith("/app/articles") || path.startsWith("/app/achats") || path.startsWith("/app/negoce")) return "gestion";
  if (path.startsWith("/app/crm")) return "crm";
  if (path.startsWith("/app/clients")) return "data";
  if (path.startsWith("/app/data")) return "data";
  if (path.startsWith("/app/statistiques")) return "statistiques";
  if (path.startsWith("/app/equipe")) return "data";
  // Administration (GYL 11 déc.) : l'arbre société (sauf ce qui est rangé dans Data ou Articles), les caisses connectées, sauvegardes et restauration.
  const soc = path.match(/^\/app\/parametres\/societe\/([a-z0-9-]+)/);
  if (soc && !DANS_DATA.has(soc[1]) && !DANS_ARTICLES.has(soc[1])) return "administration";
  if (path === "/app/parametres/societe" || path.startsWith("/app/parametres/caisses-connectees") || path.startsWith("/app/parametres/sauvegardes") || path.startsWith("/app/parametres/restauration") || path.startsWith("/app/parametres/integrite") || path.startsWith("/app/parametres/securite") || path.startsWith("/app/parametres/clotures-periodiques") || path.startsWith("/app/parametres/tables") || path.startsWith("/app/parametres/maintenance")) return "administration";
  if (path.startsWith("/app/parametres")) return "parametres";
  return "encaissement";
}

/** Module Encaissement visible dans le back office (option de test dans Paramètres › Activité et modules). */
export const encaissementBackOffice = (settings: TenantSettings) => settings.company?.encaissementBackOffice === true;

/** Champs libres d'un ticket, selon le métier et les modules actifs. */
export function freeFields(metier: string, settings: TenantSettings): { key: string; label: string; options?: string[] }[] {
  const out: { key: string; label: string; options?: string[] }[] = [];
  if (settings.modules.tables) {
    out.push({ key: "table", label: "N° de table" });
    out.push({ key: "service", label: "Service", options: ["Sur place", "À emporter", "Livraison"] });
  }
  if (settings.modules.prestataire) out.push({ key: "prestataire", label: "Prestataire" });
  if (metier === "detail" || !out.length) {
    out.push({ key: "reference", label: "Référence / bon de commande" });
  }
  out.push({ key: "commentaire", label: "Commentaire" });
  return out;
}
