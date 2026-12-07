// Organisation des menus du back-office : 5 modules, chacun avec des sections repliables.
import type { TenantSettings } from "./metiers";

export type NavItem = { label: string; href: string; icon: string };
export type NavSection = { title: string; icon: string; items: NavItem[] };
export type NavModule = { key: string; label: string; icon: string; description: string; home: string; sections: NavSection[]; managerOnly?: boolean };

export function freeFieldsLabel(metier: string) {
  if (metier === "restauration") return "Modification table / service";
  if (metier === "services") return "Modification du prestataire";
  return "Modification des champs libres";
}

export function buildModules(metier: string, settings: TenantSettings, isManager: boolean): NavModule[] {
  const m = settings.modules;
  const modules: NavModule[] = [
    {
      key: "encaissement",
      label: "Encaissement",
      icon: "💳",
      description: "Caisse, tickets, règlements et clôtures",
      home: "/app/caisse",
      sections: [
        {
          title: "Ventes",
          icon: "🧾",
          items: [
            { label: "Saisie d'un ticket", href: "/app/caisse", icon: "💳" },
            { label: "Consultation des tickets", href: "/app/ventes", icon: "🔍" },
            { label: "Consultation lignes de tickets", href: "/app/ventes/lignes", icon: "📄" },
            { label: "Annulation d'un ticket", href: "/app/ventes/modifier?action=annulation", icon: "↩️" },
            ...(m.clients ? [{ label: "Rattachement à un client", href: "/app/ventes/modifier?action=client", icon: "👤" }] : []),
            { label: "Modification du vendeur", href: "/app/ventes/modifier?action=vendeur", icon: "🧑‍💼" },
            { label: freeFieldsLabel(metier), href: "/app/ventes/modifier?action=libres", icon: "✏️" },
            { label: "Articles vendus", href: "/app/ventes/articles", icon: "📦" },
            { label: "Liste des règlements", href: "/app/encaissements", icon: "💶" },
            { label: "Modification des règlements", href: "/app/ventes/modifier?action=reglement", icon: "🔁" },
          ],
        },
        {
          title: "Journées",
          icon: "📅",
          items: [{ label: "Clôture de caisse (Z)", href: "/app/cloture", icon: "🔒" }],
        },
        {
          title: "Tarifs",
          icon: "🏷️",
          items: [{ label: "Articles et prix", href: "/app/articles", icon: "🏷️" }],
        },
        {
          title: "Éditions",
          icon: "🖨️",
          items: [
            { label: "Export des règlements (Excel)", href: "/app/encaissements-export", icon: "⬇️" },
            { label: "Export des articles vendus (Excel)", href: "/app/ventes/articles-export", icon: "⬇️" },
          ],
        },
      ],
    },
    {
      key: "gestion",
      label: "Gestion",
      icon: "📊",
      description: "Stocks, articles et statistiques",
      home: "/app/tableau-de-bord",
      sections: [
        {
          title: "Activité",
          icon: "📊",
          items: [
            { label: "Tableau de bord des ventes", href: "/app/tableau-de-bord", icon: "📊" },
            { label: "Articles vendus", href: "/app/ventes/articles", icon: "📈" },
          ],
        },
        {
          title: "Stocks",
          icon: "📦",
          items: [
            { label: "Stock disponible", href: "/app/stock", icon: "📦" },
            { label: "Mouvements de stock", href: "/app/stock/mouvements", icon: "🔁" },
            { label: "Valorisation du stock", href: "/app/stock/valorisation", icon: "💰" },
            { label: "Tableau de bord du stock", href: "/app/stock/tableau", icon: "📈" },
          ],
        },
        {
          title: "Articles",
          icon: "🏷️",
          items: [
            { label: "Articles et catégories", href: "/app/articles", icon: "🏷️" },
            { label: "Nouvel article", href: "/app/articles?edit=new", icon: "➕" },
          ],
        },
      ],
    },
    {
      key: "clients",
      label: "Clients",
      icon: "👥",
      description: "Fichier clients, prospects, fidélité",
      home: "/app/clients",
      sections: [
        {
          title: "Gestion des clients",
          icon: "👥",
          items: [
            { label: "Fichier clients", href: "/app/clients", icon: "📇" },
            { label: "Prospects", href: "/app/clients?statut=prospect", icon: "🎯" },
            { label: "Nouveau client", href: "/app/clients/fiche", icon: "➕" },
            { label: "Articles achetés", href: "/app/clients/articles", icon: "🛍️" },
            { label: "Tableau de bord clients", href: "/app/clients/tableau", icon: "📊" },
            ...(isManager ? [{ label: "Carte de fidélité", href: "/app/clients/fidelite", icon: "🎁" }] : []),
          ],
        },
      ],
    },
    {
      key: "collaborateurs",
      label: "Collaborateurs",
      icon: "🧑‍🤝‍🧑",
      description: "Équipe, rôles et accès",
      home: "/app/equipe",
      managerOnly: true,
      sections: [
        { title: "Collaborateurs", icon: "🧑‍🤝‍🧑", items: [{ label: "Équipe", href: "/app/equipe", icon: "👥" }] },
      ],
    },
    {
      key: "parametres",
      label: "Paramètres",
      icon: "⚙️",
      description: "Métier, modules, paiements, TVA, ticket",
      home: "/app/parametres",
      managerOnly: true,
      sections: [
        {
          title: "Commerce",
          icon: "🏪",
          items: [
            { label: "Établissement", href: "/app/parametres/etablissement", icon: "🏪" },
            { label: "Caisses (postes)", href: "/app/parametres/caisses", icon: "🖥️" },
            { label: "Vendeurs et droits", href: "/app/equipe", icon: "🧑‍💼" },
          ],
        },
        {
          title: "Caisse",
          icon: "💳",
          items: [
            { label: "Modules, paiements et TVA", href: "/app/parametres", icon: "⚙️" },
            { label: "Pièces et billets", href: "/app/parametres/especes", icon: "🪙" },
            { label: "Motifs de démarque", href: "/app/parametres/demarque", icon: "📉" },
          ],
        },
        {
          title: "Modèles d'impression",
          icon: "🖨️",
          items: [{ label: "Modèle de ticket", href: "/app/parametres/ticket", icon: "🧾" }],
        },
      ],
    },
  ];
  return modules.filter((mod) => isManager || !mod.managerOnly);
}

/** Retrouve le module d'une page à partir de son adresse. */
export function moduleForPath(path: string): string {
  if (path.startsWith("/app/tableau-de-bord") || path.startsWith("/app/articles") || path.startsWith("/app/stock")) return "gestion";
  if (path.startsWith("/app/clients")) return "clients";
  if (path.startsWith("/app/equipe")) return "collaborateurs";
  if (path.startsWith("/app/parametres")) return "parametres";
  return "encaissement";
}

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
