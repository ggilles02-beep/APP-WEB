// Périphériques supplémentaires d'une caisse (GYL 11 déc. : « plusieurs imprimantes tickets, plusieurs bornes de prix,
// des imprimantes A4 »). Les périphériques principaux restent dans Peripheriques ; les autres sont décrits par type.
export type TypeAutre = "imprimante" | "a4" | "tiroir" | "lecteur" | "afficheur" | "tpe" | "balance" | "borne";
export type ChampP = { k: string; label: string; type: "select" | "text" | "number" | "bool"; options?: [string, string][]; def: string | number | boolean; max?: number };
export type PeripheriqueAutre = { id: string; type: TypeAutre; nom: string; r: Record<string, string | number | boolean> };

const CONNEXION: [string, string][] = [["systeme", "Imprimante du système"], ["usb", "USB directe"], ["serie", "Série"], ["reseau", "Réseau (IP)"]];
export const TYPES_AUTRES: Record<TypeAutre, { titre: string; champs: ChampP[] }> = {
  imprimante: { titre: "Imprimante ticket", champs: [
    { k: "modele", label: "Modèle", type: "text", def: "", max: 80 },
    { k: "usage", label: "Usage", type: "select", options: [["tickets", "Tickets de caisse"], ["cuisine", "Bons cuisine"], ["bar", "Bons bar"], ["etiquettes", "Étiquettes"], ["autre", "Autre"]], def: "tickets" },
    { k: "connexion", label: "Branchement", type: "select", options: CONNEXION, def: "systeme" },
    { k: "adresse", label: "Adresse IP ou port", type: "text", def: "", max: 120 },
    { k: "largeur", label: "Largeur du papier", type: "select", options: [["80", "80 mm"], ["58", "58 mm"]], def: "80" },
    { k: "charset", label: "Jeu de caractères", type: "select", options: [["pc858", "PC858"], ["pc850", "PC850"], ["wpc1252", "Windows-1252"]], def: "pc858" },
    { k: "coupe", label: "Coupe automatique du papier", type: "bool", def: true },
  ] },
  a4: { titre: "Imprimante A4", champs: [
    { k: "modele", label: "Modèle", type: "text", def: "", max: 80 },
    { k: "usage", label: "Documents", type: "select", options: [["tous", "Tous les documents"], ["factures", "Factures et avoirs"], ["devis", "Devis et commandes"], ["livraisons", "Bons de livraison"], ["etiquettes", "Étiquettes"], ["rapports", "Rapports et éditions"]], def: "tous" },
    { k: "connexion", label: "Branchement", type: "select", options: [["systeme", "Imprimante du système"], ["reseau", "Réseau (IP)"]], def: "systeme" },
    { k: "adresse", label: "Adresse IP", type: "text", def: "", max: 120 },
    { k: "format", label: "Format", type: "select", options: [["A4", "A4"], ["A5", "A5"], ["Lettre", "Lettre US"]], def: "A4" },
    { k: "orientation", label: "Orientation", type: "select", options: [["portrait", "Portrait"], ["paysage", "Paysage"]], def: "portrait" },
    { k: "bac", label: "Bac", type: "text", def: "", max: 30 },
    { k: "exemplaires", label: "Exemplaires", type: "number", def: 1 },
    { k: "rectoVerso", label: "Recto verso", type: "bool", def: false },
    { k: "couleur", label: "Couleur", type: "bool", def: true },
  ] },
  tiroir: { titre: "Tiroir-caisse", champs: [
    { k: "branchement", label: "Branchement", type: "select", options: [["imprimante", "Relié à une imprimante ticket"], ["independant", "Indépendant (USB ou série)"]], def: "imprimante" },
    { k: "broche", label: "Connecteur", type: "select", options: [["0", "Broche 2"], ["1", "Broche 5"]], def: "0" },
    { k: "impulsion", label: "Durée de l'impulsion (ms)", type: "number", def: 100 },
  ] },
  lecteur: { titre: "Lecteur de codes-barres", champs: [
    { k: "mode", label: "Mode", type: "select", options: [["clavier", "Émulation clavier"], ["camera", "Caméra"], ["serie", "Série"]], def: "clavier" },
    { k: "suffixe", label: "Fin de lecture", type: "select", options: [["entree", "Entrée"], ["tab", "Tabulation"], ["aucun", "Aucune"]], def: "entree" },
  ] },
  afficheur: { titre: "Afficheur client", champs: [
    { k: "modele", label: "Modèle", type: "text", def: "", max: 80 },
    { k: "type", label: "Type", type: "select", options: [["ecran", "Second écran"], ["serie", "Afficheur 2 lignes série"]], def: "ecran" },
    { k: "message", label: "Message d'accueil", type: "text", def: "Bienvenue", max: 40 },
  ] },
  tpe: { titre: "Terminal de paiement", champs: [
    { k: "type", label: "Type", type: "select", options: [["autonome", "Autonome"], ["connecte", "Relié à la caisse"]], def: "autonome" },
    { k: "connexion", label: "Connexion", type: "select", options: [["", "—"], ["usb", "USB"], ["serie", "Série"], ["reseau", "Réseau"]], def: "" },
    { k: "adresse", label: "Adresse ou port", type: "text", def: "", max: 120 },
  ] },
  balance: { titre: "Balance", champs: [
    { k: "modele", label: "Modèle", type: "text", def: "", max: 80 },
    { k: "type", label: "Type", type: "select", options: [["serie", "Série"], ["usb", "USB"]], def: "serie" },
    { k: "protocole", label: "Protocole ou modèle", type: "text", def: "", max: 40 },
  ] },
  borne: { titre: "Borne de prix", champs: [
    { k: "type", label: "Type", type: "select", options: [["ecran", "Tablette ou écran"], ["reseau", "Borne réseau (IP)"]], def: "ecran" },
    { k: "adresse", label: "Adresse IP et port", type: "text", def: "", max: 120 },
    { k: "message", label: "Message d'attente", type: "text", def: "Scannez un article", max: 60 },
    { k: "delai", label: "Affichage du prix (s)", type: "number", def: 8 },
  ] },
};
export const estTypeAutre = (t: string): t is TypeAutre => t in TYPES_AUTRES;
export const valeurAutre = (p: PeripheriqueAutre, c: ChampP) => p.r[c.k] ?? c.def;

/** Relit les périphériques supplémentaires du formulaire (champs pa_id, pa_type_<id>, pa_nom_<id>, pa_<id>_<champ>). */
export function lireAutres(f: FormData): PeripheriqueAutre[] {
  return f.getAll("pa_id").map(String).filter((id) => /^[\w-]{1,40}$/.test(id)).slice(0, 30).flatMap((id) => {
    const type = String(f.get(`pa_type_${id}`) ?? "");
    if (!estTypeAutre(type)) return [];
    const r: PeripheriqueAutre["r"] = {};
    for (const c of TYPES_AUTRES[type].champs) {
      const v = f.get(`pa_${id}_${c.k}`);
      if (c.type === "bool") r[c.k] = v === "on";
      else if (c.type === "number") r[c.k] = Math.max(0, Math.min(9999, Math.round(Number(v) || Number(c.def))));
      else if (c.type === "select") r[c.k] = c.options!.some(([o]) => o === String(v)) ? String(v) : String(c.def);
      else r[c.k] = String(v ?? "").trim().slice(0, c.max ?? 60);
    }
    return [{ id, type, nom: String(f.get(`pa_nom_${id}`) ?? "").trim().slice(0, 40) || TYPES_AUTRES[type].titre, r }];
  });
}
