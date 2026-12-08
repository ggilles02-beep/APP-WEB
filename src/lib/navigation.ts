// Organisation des menus du back-office : 5 modules, chacun avec des sections repliables.
import type { TenantSettings } from "./metiers";
import { SOCIETE_BASE, SOCIETE_TREE } from "./societe";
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

export function freeFieldsLabel(metier: string) {
  if (metier === "restauration") return "Modifier table / service";
  if (metier === "services") return "Modifier le prestataire";
  return "Modifier les infos du ticket";
}

/** Modules et rubriques ; avec des droits (utilisateur non gérant), seules les rubriques autorisées restent. null = tout. */
export function buildModules(metier: string, settings: TenantSettings, d: Droits | null): NavModule[] {
  const m = settings.modules;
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
            ...(m.planning ? [{ label: "Planning des rendez-vous", href: "/app/caisse/planning", icon: "planning" }] : []),
            { label: "Tickets", href: "/app/ventes", icon: "ticket" },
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
      description: "Chiffres, stocks et catalogue d'articles",
      home: "/app/module/gestion",
      sections: [
        {
          title: "Activité",
          icon: "dashboard",
          items: [
            { label: "Tableau de bord", href: "/app/tableau-de-bord", icon: "dashboard" },
            { label: "Articles vendus", href: "/app/ventes/articles", icon: "ventes" },
          ],
        },
        {
          title: "Stocks",
          icon: "stock",
          items: [
            { label: "Disponible article", href: "/app/stock", icon: "stock" },
            { label: "Disponible par établissement", href: "/app/stock/etablissements", icon: "etablissement" },
            { label: "Flash article (stock)", href: "/app/stock/flash", icon: "fiche" },
            { label: "Flash article (prix de vente)", href: "/app/stock/flash-prix", icon: "tarifs" },
            soon("Stock local", "stock"),
            { label: "Tableau de bord par article", href: "/app/stock/par-article", icon: "dashboard" },
            { label: "Tableau de bord du stock", href: "/app/stock/tableau", icon: "dashboard" },
            soon("Tableau de bord à la dimension", "dashboard"),
            soon("Tableau de bord des mouvements internes", "dashboard"),
            soon("Lignes des mouvements internes", "lignes"),
            soon("Tableau de bord avancé", "dashboard"),
            { label: "Étiquettes", href: "/app/articles/etiquettes", icon: "tarifs" },
            soon("Numéros de série", "liste"),
            { label: "Mouvements", href: "/app/stock/mouvements", icon: "mouvements" },
            { label: "Valorisation du stock", href: "/app/stock/valorisation", icon: "valorisation" },
          ],
        },
        { title: "Transferts", icon: "modifier", items: [soon("Transferts entre dépôts", "modifier"), soon("Liste des transferts", "liste")] },
        {
          title: "Mouvements exceptionnels",
          icon: "demarque",
          items: [
            { label: "Saisir un mouvement exceptionnel", href: "/app/stock/exceptionnels", icon: "nouveau" },
            { label: "Liste des mouvements exceptionnels", href: "/app/stock/exceptionnels?liste=1", icon: "liste" },
          ],
        },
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
            { label: "Éditions", href: "/app/achats/editions", icon: "fiche" },
          ],
        },
        {
          title: "Vente négoce",
          icon: "ventes",
          items: [
            { label: "Saisie", href: "/app/negoce/saisie", icon: "nouveau" },
            { label: "Consultation", href: "/app/negoce/consultation", icon: "liste" },
            { label: "Modification", href: "/app/negoce/modification", icon: "modifier" },
            { label: "Génération", href: "/app/negoce/generation", icon: "achats" },
            { label: "Traitements", href: "/app/negoce/traitements", icon: "mouvements" },
            { label: "Analyses", href: "/app/negoce/analyses", icon: "dashboard" },
            { label: "Natures de pièces", href: "/app/negoce/natures", icon: "liste" },
          ],
        },
        { title: "Réassortiment", icon: "achats", items: [{ label: "Propositions de réassort", href: "/app/stock/reassort", icon: "achats" }] },
        {
          title: "Commandes",
          icon: "document",
          items: [
            { label: "Commandes fournisseurs", href: "/app/stock/commandes", icon: "document" },
            { label: "Nouvelle commande", href: "/app/stock/commandes/fiche", icon: "nouveau" },
          ],
        },
        {
          title: "Réceptions",
          icon: "stock",
          items: [
            { label: "Réceptions", href: "/app/stock/receptions", icon: "liste" },
            { label: "Réception sans commande", href: "/app/stock/receptions/fiche", icon: "nouveau" },
          ],
        },
        { title: "Inventaire", icon: "liste", items: [{ label: "Inventaires", href: "/app/stock/inventaires", icon: "liste" }] },
        {
          title: "Catalogue",
          icon: "tarifs",
          items: [
            { label: "Articles et prix", href: "/app/articles", icon: "tarifs" },
            { label: "Nouvel article", href: "/app/articles/fiche", icon: "nouveau" },
            { label: "Dimensions et grilles", href: `${SOCIETE_BASE}/dimensions`, icon: "liste" },
            { label: "Listes de choix (rayons, marques…)", href: `${SOCIETE_BASE}/listes-articles`, icon: "liste" },
            { label: "Fournisseurs", href: `${SOCIETE_BASE}/fournisseurs`, icon: "clients" },
          ],
        },
      ],
    },
    {
      key: "clients",
      label: "Clients",
      icon: "clients",
      color: "#db2777",
      description: "Fichier clients, prospects et fidélité",
      home: "/app/module/clients",
      sections: [
        {
          title: "Clients",
          icon: "clients",
          items: [
            { label: "Fichier clients", href: "/app/clients", icon: "clients" },
            { label: "Prospects", href: "/app/clients?statut=prospect", icon: "prospects" },
            { label: "Nouveau client", href: "/app/clients/fiche", icon: "nouveau" },
            { label: "Articles achetés", href: "/app/clients/articles", icon: "achats" },
            { label: "Tableau de bord", href: "/app/clients/tableau", icon: "dashboard" },
            { label: "Carte de fidélité", href: "/app/clients/fidelite", icon: "fidelite" },
          ],
        },
      ],
    },
    {
      // Remplace l'ancien module Collaborateurs (demande GYL, 8 déc.) : vendeurs et droits sont dans Paramètres.
      key: "statistiques",
      label: "Statistics",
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
            { label: "Mes modèles d'analyse", href: "/app/statistiques?mes=1", icon: "liste" },
          ],
        },
        {
          title: "Ventes",
          icon: "ventes",
          items: [
            { label: "Tableau de bord", href: "/app/tableau-de-bord", icon: "dashboard" },
            { label: "Articles vendus", href: "/app/ventes/articles", icon: "ventes" },
            { label: "Journal des ventes", href: "/app/ventes", icon: "ticket" },
            { label: "Lignes de vente", href: "/app/ventes/lignes", icon: "lignes" },
            { label: "Encaissements", href: "/app/encaissements", icon: "reglements" },
            { label: "Ventes par vendeur", href: "/app/statistiques/analyse?modele=ca-vendeur", icon: "vendeur" },
            { label: "Ventes par famille", href: "/app/statistiques/analyse?modele=ventes-famille", icon: "liste" },
            { label: "Marges", href: "/app/statistiques/analyse?modele=marge-famille", icon: "valorisation" },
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
        ...(m.stock
          ? [{
              title: "Stock",
              icon: "stock",
              items: [
                { label: "Tableau de bord du stock", href: "/app/stock/tableau", icon: "dashboard" },
                { label: "Tableau de bord par article", href: "/app/stock/par-article", icon: "dashboard" },
                { label: "Valorisation du stock", href: "/app/stock/valorisation", icon: "valorisation" },
              ],
            }]
          : []),
      ],
    },
    ...(m.data
      ? [{
          key: "data",
          label: "Data",
          icon: "data",
          color: "#0891b2",
          description: "Import, export, sauvegarde et statistiques",
          home: "/app/module/data",
          managerOnly: true,
          sections: [
            {
              title: "Articles",
              icon: "articles",
              items: [
                { label: "Articles", href: "/app/articles", icon: "articles" },
                { label: "Nouvel article", href: "/app/articles/fiche", icon: "nouveau" },
                { label: "Étiquettes", href: "/app/articles/etiquettes", icon: "tarifs" },
                ...(metier === "services" ? [{ label: "Prestations", href: "/app/articles", icon: "planning" }] : [soon("Prestations", "planning")]),
                { label: "Nature de travail article", href: `${SOCIETE_BASE}/listes-articles`, icon: "liste" },
                { label: "Édition des articles", href: `${SOCIETE_BASE}/export`, icon: "editions" },
                soon("Création à partir de photos", "nouveau"),
                { label: "Modification en série des articles", href: "/app/articles/serie", icon: "editer" },
                soon("Modification en série par image", "editer"),
                soon("Modification en série des prestations", "editer"),
                { label: "Suppression en série", href: "/app/articles/suppression", icon: "annuler" },
                soon("Référencement", "fiche"),
              ],
            },
            {
              title: "Fichiers de base",
              icon: "document",
              flat: true,
              items: [
                { label: "Clients", href: "/app/clients", icon: "clients" },
                { label: "Fournisseurs", href: `${SOCIETE_BASE}/fournisseurs`, icon: "achats" },
                { label: "Établissements", href: "/app/parametres/etablissement", icon: "etablissement" },
                { label: "Commerciaux", href: "/app/equipe", icon: "vendeur" },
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
            {
              title: "Base de données",
              icon: "liste",
              items: [{ label: "Tables", href: "/app/data/tables", icon: "liste" }],
            },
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
            { label: "Écran de vente", href: "/app/parametres/ecran-vente", icon: "caisse" },
            ...(m.salle || m.planning ? [{ label: m.salle && m.planning ? "Tables et planning" : m.salle ? "Plan de salle" : "Planning", href: "/app/parametres/salles", icon: m.salle ? "salle" : "planning" }] : []),
            { label: "Catégories d'articles", href: "/app/parametres/categories", icon: "tarifs" },
            soon("Modification en série", "editer"),
            soon("Libération des caisses", "annuler"),
            { label: "Poste de travail", href: "/app/parametres/postes", icon: "postes" },
            soon("Badges", "fiche"),
            soon("Empreintes digitales", "fiche"),
            { label: "Vendeurs", href: "/app/equipe", icon: "vendeur" },
            { label: "Établissement", href: "/app/parametres/etablissement", icon: "etablissement" },
            { label: "Modes de paiement, TVA et modules", href: "/app/parametres", icon: "reglements" },
            { label: "Motifs de démarque", href: "/app/parametres/demarque", icon: "demarque" },
            { label: "Pièces et billets", href: "/app/parametres/especes", icon: "especes" },
            soon("Devises", "billet"),
            soon("Taux de devises", "valorisation"),
            soon("Table de correspondance", "liste"),
            soon("Détaxes", "document"),
          ],
        },
        {
          title: "Modèles d'impression",
          icon: "editions",
          items: [{ label: "Modèle de ticket", href: "/app/parametres/ticket", icon: "modele" }],
        },
        {
          title: "Administration",
          icon: "general",
          items: [
            // Accès directs aux réglages les plus utilisés, en plus de l'arbre complet.
            { label: "Droits et autorisations", icon: "collaborateurs", href: `${SOCIETE_BASE}/droits` },
            { label: "Langue", icon: "document", href: `${SOCIETE_BASE}/langue` },
            { label: "Dimensions et grilles", icon: "liste", href: `${SOCIETE_BASE}/dimensions` },
            { label: "Listes de choix (articles)", icon: "liste", href: `${SOCIETE_BASE}/listes-articles` },
            ...SOCIETE_TREE.map((g) => ({
            label: g.label,
            icon: g.icon,
            href: `#dossier-${g.key}`,
            children: g.items.map((r) => (r.kind === "soon" ? soon(r.label, r.icon) : { label: r.label, icon: r.icon, href: `${SOCIETE_BASE}/${r.slug}` })),
          })),
          ],
        },
        { title: "Documents", icon: "document", items: [soon("Modèles de documents", "document")] },
        { title: "Traitements", icon: "general", items: [soon("Traitements de fin de période", "journee")] },
        { title: "Assistance", icon: "general", items: [soon("Aide et contact", "document")] },
      ],
    },
  ];
  // Le back office n'affiche pas l'Encaissement (vente = front office sur les caisses), sauf option de test.
  // Le catalogue des droits (d = null) le garde : ses droits servent au front office.
  if (d && settings.company?.encaissementBackOffice !== true) modules.splice(modules.findIndex((x) => x.key === "encaissement"), 1);
  if (!d || d.gerant) return modules;
  const garde = (mk: string, items: NavItem[]): NavItem[] =>
    items.flatMap((i) => {
      if (i.children) { const c = garde(mk, i.children); return c.some((x) => !x.soon) ? [{ ...i, children: c }] : []; }
      if (i.soon) return [i];
      if (!d.action("cloture") && (i.href === "/app/cloture" || i.href === "/app/journee/fermeture")) return [];
      return d.rubrique(mk, i.href) === "aucun" ? [] : [i];
    });
  return modules
    .map((mod) => ({
      ...mod,
      sections: mod.sections
        .filter((sec) => sec.title !== "Corrections" || d.action("corrections") || d.action("annulation"))
        .map((sec) => ({ ...sec, items: garde(mod.key, sec.items) }))
        .filter((sec) => flatItems(sec.items).some((i) => !i.soon)),
    }))
    .filter((mod) => mod.sections.length > 0);
}

/** Retrouve le module d'une page à partir de son adresse. */
export function moduleForPath(path: string): string {
  const mm = path.match(/^\/app\/module\/([a-z]+)/);
  if (mm) return mm[1];
  if (path.startsWith("/app/tableau-de-bord") || path.startsWith("/app/articles") || path.startsWith("/app/stock") || path.startsWith("/app/achats") || path.startsWith("/app/negoce")) return "gestion";
  if (path.startsWith("/app/clients")) return "clients";
  if (path.startsWith("/app/data")) return "data";
  if (path.startsWith("/app/statistiques")) return "statistiques";
  if (path.startsWith("/app/equipe")) return "parametres";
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
