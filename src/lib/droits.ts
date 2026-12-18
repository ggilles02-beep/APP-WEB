// Droits et autorisations (Administration > Droits et autorisations).
// Un profil donne un niveau par module et, au besoin, par rubrique, plus des actions sensibles.
// Le gérant (rôle « gerant ») a toujours tous les droits. Chaque autre utilisateur a un profil.
import type { TenantSettings } from "./metiers";
import { buildModules, flatItems, type NavModule } from "./navigation";

export type Niveau = "aucun" | "voir" | "modifier" | "tout";
export const NIVEAUX: { key: Niveau; label: string; aide: string }[] = [
  { key: "aucun", label: "Aucun", aide: "Rubrique masquée et page refusée" },
  { key: "voir", label: "Voir", aide: "Consultation seule" },
  { key: "modifier", label: "Modifier", aide: "Créer et modifier" },
  { key: "tout", label: "Tout", aide: "Créer, modifier et supprimer" },
];
export const RANG: Record<Niveau, number> = { aucun: 0, voir: 1, modifier: 2, tout: 3 };

export type ActionKey = "remises" | "corrections" | "annulation" | "cloture" | "tiroir" | "choixCaisse" | "stockAutres" | "ventesAutres" | "voirPrixAchat" | "retourSansControle" | "demandeTransfert" | "inventaireCaisse" | "flashStock" | "changerVendeur" | "factureTicket" | "devisCaisse" | "devisConsulter" | "devisFacturer" | "garanties" | "reservationCaisse" | "arrhesRembourser" | "retourEspeces";
export const ACTIONS: { key: ActionKey; label: string }[] = [
  { key: "remises", label: "Faire des remises à la caisse" },
  { key: "corrections", label: "Corriger un ticket (client, vendeur, informations)" },
  { key: "annulation", label: "Annuler un ticket" },
  { key: "cloture", label: "Fermer la journée et faire la clôture (Z)" },
  { key: "tiroir", label: "Ouvrir le tiroir-caisse sans vente" },
  { key: "choixCaisse", label: "Choisir une autre caisse que celle du poste" },
  { key: "stockAutres", label: "Voir le stock des autres établissements et du dépôt central" },
  { key: "ventesAutres", label: "Voir les tickets et les ventes des autres établissements" },
  { key: "voirPrixAchat", label: "Voir les prix d'achat et de revient (promotions)" },
  { key: "retourSansControle", label: "Faire un retour client sans ticket d'origine" },
  { key: "demandeTransfert", label: "Créer une demande de transfert (stock d'un autre établissement)" },
  { key: "inventaireCaisse", label: "Faire l'inventaire de son dépôt depuis la caisse (front office)" },
  { key: "flashStock", label: "Voir le stock d'un article depuis la caisse (bouton Flash stock)" },
  { key: "changerVendeur", label: "Choisir un autre vendeur sur le ticket (nom du vendeur en haut de la caisse)" },
  { key: "factureTicket", label: "Établir ou rééditer une facture A4 à partir d'un ticket" },
  { key: "devisCaisse", label: "Établir un devis A4 depuis la caisse (bouton Devis / note)" },
  { key: "devisConsulter", label: "Consulter les devis établis en caisse (réimprimer, transformer en vente)" },
  { key: "devisFacturer", label: "Générer la facture d'un devis (comptabilité : facture négoce, sortie de stock)" },
  { key: "garanties", label: "Consulter les garanties des articles vendus" },
  { key: "reservationCaisse", label: "Réserver des articles pour un client depuis la caisse (arrhes comprises)" },
  { key: "arrhesRembourser", label: "Rembourser ou conserver des arrhes (annulation, réservation expirée)" },
  { key: "retourEspeces", label: "Rembourser un retour client en espèces (sortie du tiroir)" },
];
/** Actions autorisées tant que le profil n'a rien décidé (ajoutées après la création des profils). */
export const ACTIONS_OUI_PAR_DEFAUT: Partial<Record<ActionKey, boolean>> = { stockAutres: true, ventesAutres: true, voirPrixAchat: true, demandeTransfert: true, flashStock: true, changerVendeur: true, factureTicket: true, devisCaisse: true, devisConsulter: true, garanties: true, reservationCaisse: true };

export type Profil = {
  code: string;
  label: string;
  modules: Record<string, Niveau>; // niveau par défaut de toutes les rubriques du module
  rubriques: Record<string, Niveau>; // exceptions, par adresse de rubrique
  actions: Partial<Record<ActionKey, boolean>>;
  remiseMax: number; // en %
  systeme?: boolean;
};

const tous = (n: Niveau): Record<string, Niveau> => ({ encaissement: n, gestion: n, stock: n, clients: n, statistiques: n, data: n, parametres: n, administration: n, crm: n });

export const PROFILS_DEFAUT: Profil[] = [
  {
    code: "GERANT", label: "Gérant", systeme: true, modules: tous("tout"), rubriques: {},
    actions: { remises: true, corrections: true, annulation: true, cloture: true, tiroir: true, choixCaisse: true }, remiseMax: 100,
  },
  {
    code: "RESPONSABLE", label: "Responsable de magasin",
    modules: { encaissement: "tout", gestion: "tout", clients: "tout", statistiques: "modifier", data: "modifier", parametres: "aucun" }, rubriques: {},
    actions: { remises: true, corrections: true, annulation: true, cloture: true, tiroir: true, choixCaisse: true }, remiseMax: 30,
  },
  {
    code: "VENDEUR", label: "Vendeur",
    modules: { encaissement: "modifier", gestion: "voir", clients: "modifier", statistiques: "aucun", data: "aucun", parametres: "aucun" }, rubriques: { "clients:/app/clients/fidelite": "aucun" },
    actions: { remises: true, corrections: true, annulation: false, cloture: false, tiroir: false, choixCaisse: false }, remiseMax: 10,
  },
  {
    code: "CAISSIER", label: "Caissier",
    modules: { encaissement: "modifier", gestion: "aucun", clients: "voir", statistiques: "aucun", data: "aucun", parametres: "aucun" }, rubriques: { "clients:/app/clients/fidelite": "aucun" },
    actions: { remises: false, corrections: false, annulation: false, cloture: true, tiroir: true, choixCaisse: false }, remiseMax: 0,
  },
];

/** Profils du commerce : ceux enregistrés, sinon ceux par défaut (le vendeur reprend les anciennes cases de droits). */
export function profilsFor(s: TenantSettings): Profil[] {
  const saved = (s.company?.profils ?? null) as Profil[] | null;
  if (saved?.length) {
    const g = PROFILS_DEFAUT[0];
    return [g, ...saved.filter((p) => p.code !== "GERANT")];
  }
  // Reprise des anciens réglages « Droits des vendeurs ».
  const old = (s.company?.droits ?? {}) as Record<string, boolean>;
  const remiseOld = Number(s.company?.rubriques?.tarifs?.remiseMaxVendeur ?? NaN);
  return PROFILS_DEFAUT.map((p) => {
    if (p.code !== "VENDEUR") return p;
    const v: Profil = { ...p, modules: { ...p.modules }, actions: { ...p.actions } };
    if (old.gestion === false) { v.modules.gestion = "aucun"; v.modules.statistiques = "aucun"; }
    if (old.gestion === true) v.modules.statistiques = "voir";
    if (old.clients === false) v.modules.clients = "aucun";
    for (const k of ["remises", "corrections", "cloture", "tiroir"] as const) if (typeof old[k] === "boolean") v.actions[k] = old[k];
    if (Number.isFinite(remiseOld)) v.remiseMax = remiseOld;
    return v;
  });
}

/** Profil d'un utilisateur (le gérant a toujours le profil Gérant). */
export function profilDe(user: { id: string; role: string }, s: TenantSettings): Profil {
  const all = profilsFor(s);
  if (user.role === "gerant") return all[0];
  const code = (s.company?.profilsUtilisateurs ?? {})[user.id] as string | undefined;
  return all.find((p) => p.code === code && p.code !== "GERANT") ?? all.find((p) => p.code === "VENDEUR") ?? all[1];
}

/** Adresse de rubrique sans paramètres. */
export const cleRubrique = (href: string) => href.split("?")[0].split("#")[0];

/** Toutes les rubriques actives (hors « à venir »), avec leur module. */
export function catalogue(metier: string, s: TenantSettings): { module: NavModule; items: { label: string; href: string; section: string }[] }[] {
  return buildModules(metier, s, null).map((m) => ({
    module: m,
    items: m.sections.flatMap((sec) => flatItems(sec.items).filter((i) => !i.soon && i.href.startsWith("/")).map((i) => ({ label: i.label, href: i.href, section: sec.title }))),
  }));
}

export type Droits = {
  gerant: boolean;
  profil: Profil;
  /** Niveau d'une rubrique (adresse du menu) dans un module donné. */
  rubrique: (moduleKey: string, href: string) => Niveau;
  /** Niveau d'une page, d'après son adresse (rubrique la plus précise ; null si la page n'est pas une rubrique). */
  page: (path: string) => Niveau | null;
  action: (k: ActionKey) => boolean;
  module: (moduleKey: string) => Niveau;
};

/** Pages qui ne sont pas des rubriques du menu mais en dépendent (fiche, impression) : niveau le plus haut des rubriques citées. */
const ALIAS: Record<string, [string, string[]]> = {
  "/app/negoce/fiche": ["gestion", ["/app/negoce/saisie", "/app/negoce/modification", "/app/negoce/generation"]],
  "/app/negoce/imprimer": ["gestion", ["/app/negoce/consultation"]],
  "/app/negoce/relance": ["gestion", ["/app/negoce/relances"]],
  "/app/achats/imprimer": ["gestion", ["/app/achats/editions"]],
  // Borne de prix (Périphériques de la caisse) : ouverte par qui peut vendre.
  "/app/borne": ["encaissement", ["/app/caisse"]],
  // Listes retirées du menu Achat (GYL 10 déc.) : accessibles depuis la saisie et la consultation.
  "/app/stock/commandes": ["gestion", ["/app/achats/saisie", "/app/achats/consultation"]],
  "/app/stock/receptions": ["gestion", ["/app/achats/saisie", "/app/achats/consultation"]],
  // Dossier « Annonces et avoirs fournisseurs » retiré du menu (GYL 10 déc.) : pièces saisies et consultées depuis Saisie et Consultation.
  "/app/achats/annonces": ["gestion", ["/app/achats/saisie", "/app/achats/consultation"]],
  "/app/achats/factures": ["gestion", ["/app/achats/saisie", "/app/achats/consultation"]],
  // Rubrique Mouvements retirée du module Stock (GYL 10 déc.) : lignes ouvertes depuis les mouvements exceptionnels,
  // historique complet depuis le tableau de bord du stock.
  "/app/stock/lignes-internes": ["stock", ["/app/stock/exceptionnels"]],
  "/app/stock/mouvements": ["statistiques", ["/app/stock/tableau"]],
};

export function droitsDe(user: { id: string; role: string }, s: TenantSettings, metier: string): Droits {
  const profil = profilDe(user, s);
  const gerant = user.role === "gerant";
  // Le module Clients a été fondu dans Data (GYL, 8 déc.) : ses rubriques gardent le niveau « Clients » des profils
  // (utile aussi à la caisse), sauf exception posée dans Data.
  const estClient = (h: string) => h === "/app/clients" || h.startsWith("/app/clients/");
  const rubrique = (mk: string, href: string): Niveau => {
    if (gerant) return "tout";
    const h = cleRubrique(href);
    if (mk === "data" && estClient(h)) return profil.rubriques[`data:${h}`] ?? profil.rubriques[`clients:${h}`] ?? profil.modules.clients ?? "aucun";
    // Module Stock sorti de Gestion (GYL, 8 déc.) : sans réglage propre, il reprend le niveau Gestion du profil.
    if (mk === "stock") return profil.rubriques[`stock:${h}`] ?? profil.rubriques[`gestion:${h}`] ?? profil.modules.stock ?? profil.modules.gestion ?? "aucun";
    // Module CRM sorti de Gestion (GYL 12 déc.) : sans réglage propre, il reprend le niveau Gestion du profil.
    if (mk === "crm") return profil.rubriques[`crm:${h}`] ?? profil.rubriques[`gestion:${h}`] ?? profil.modules.crm ?? profil.modules.gestion ?? "aucun";
    // Module Administration sorti de Paramètres (GYL 11 déc.) : sans réglage propre, il reprend le niveau Paramètres du profil.
    if (mk === "administration") return profil.rubriques[`administration:${h}`] ?? profil.rubriques[`parametres:${h}`] ?? profil.modules.administration ?? profil.modules.parametres ?? "aucun";
    return profil.rubriques[`${mk}:${h}`] ?? profil.modules[mk] ?? "aucun";
  };
  let cat: ReturnType<typeof catalogue> | null = null;
  const page = (path: string): Niveau | null => {
    if (gerant) return "tout";
    cat ??= catalogue(metier, s);
    let best = -1;
    let niv: Niveau | null = null;
    for (const { module: m, items } of cat) {
      for (const i of items) {
        const h = cleRubrique(i.href);
        if (h === "/app" || !(path === h || path.startsWith(h + "/"))) continue;
        const n = rubrique(m.key, i.href);
        // La rubrique la plus précise l'emporte ; à égalité (même page dans deux modules), le niveau le plus haut.
        if (h.length > best || (h.length === best && niv && RANG[n] > RANG[niv])) { best = h.length; niv = n; }
      }
    }
    if (niv === null) {
      const a = Object.entries(ALIAS).find(([k]) => path === k || path.startsWith(k + "/"));
      if (a) niv = a[1][1].map((h) => rubrique(a[1][0], h)).reduce((x, y) => (RANG[y] > RANG[x] ? y : x), "aucun" as Niveau);
    }
    return niv;
  };
  const module = (mk: string): Niveau => {
    if (gerant) return "tout";
    const base = profil.modules[mk] ?? (mk === "stock" ? profil.modules.gestion : mk === "administration" ? profil.modules.parametres : mk === "crm" ? profil.modules.gestion : undefined) ?? "aucun";
    const exc = Object.entries(profil.rubriques).filter(([k]) => k.startsWith(mk + ":") || (mk === "clients" && k.startsWith("data:/app/clients"))).map(([, v]) => v);
    return [base, ...exc].reduce((a, b) => (RANG[b] > RANG[a] ? b : a), "aucun" as Niveau);
  };
  return { gerant, profil, rubrique, page, module, action: (k) => gerant || (profil.actions[k] ?? ACTIONS_OUI_PAR_DEFAUT[k]) === true };
}

/** Remise maximale (en %) : 100 pour le gérant ; 0 sans l'action « remises » ; sinon celle du profil. */
export function remiseMaxDe(d: Droits): number {
  if (d.gerant) return 100;
  if (!d.action("remises")) return 0;
  return Math.min(100, Math.max(0, Number(d.profil.remiseMax) || 0));
}
