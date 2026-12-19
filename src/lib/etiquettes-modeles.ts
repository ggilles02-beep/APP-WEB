// Modèles d'étiquettes (GYL 10 déc.) : format (planche A4 ou rouleau, taille en mm, marges, espacements),
// éléments affichés et taille de chacun. Modèles proposés par défaut + modèles de l'entreprise (dupliqués, modifiables).
import { euros } from "@/lib/money";
import { ean13Svg, ean13Valide } from "@/lib/barcode";

export type FormatEtq = {
  planche: boolean; // true = planche A4, false = rouleau (une étiquette par page)
  w: number; h: number; // taille de l'étiquette (mm)
  cols: number; rows: number; // planche : colonnes × lignes
  mh?: number; mg?: number; // marges haut / gauche (mm) ; vide = centré sur la page
  eh: number; ev: number; // espacement horizontal / vertical entre étiquettes (mm)
};
export const ELEMENTS = [
  { key: "bandeau", label: "Bandeau (PROMO…)" },
  { key: "commerce", label: "Nom du commerce" },
  { key: "libelle", label: "Libellé" },
  { key: "dims", label: "Dimensions (taille, couleur…)" },
  { key: "sku", label: "Code article" },
  { key: "marque", label: "Marque" },
  { key: "fournisseur", label: "Fournisseur" },
  { key: "famille", label: "Famille" },
  { key: "prixBarre", label: "Ancien prix barré (promo)" },
  { key: "prix", label: "Prix" },
  { key: "prixKg", label: "Prix au kg / à l'unité" },
  { key: "dlc", label: "Date limite (DLC)" },
  { key: "date", label: "Date d'impression" },
  { key: "barre", label: "Code-barres" },
] as const;
export type CleElement = (typeof ELEMENTS)[number]["key"];
/** Taille de police (pt) par élément ; code-barres = % de la hauteur de l'étiquette. */
export type Tailles = Partial<Record<CleElement, number>>;
export type ModeleEtq = {
  id: string; nom: string; format: FormatEtq;
  contenu: Partial<Record<CleElement, boolean>>;
  tailles: Tailles;
  align: "centre" | "gauche";
  cadre?: boolean; // bordure imprimée
  bandeau?: string; // texte du bandeau
  defaut?: boolean; // modèle proposé par le logiciel (non modifiable : on le duplique)
  libre?: boolean; // placement libre des champs (positions en mm)
  pos?: Partial<Record<CleElement, PosChamp>>;
};
export type PosChamp = { x: number; y: number; w: number; h: number; align?: "gauche" | "centre" | "droite"; gras?: boolean };
export type DonneeEtq = {
  name: string; dims: string; sku: string; marque: string; fournisseur?: string; famille?: string; code: string; priceCents: number; poids: boolean;
  promoCents?: number | null; dlc?: string | null; contenance?: number | null; // contenance en kg ou unités pour le prix au kg
};

const A4 = (w: number, h: number, cols: number, rows: number, eh = 0, ev = 0): FormatEtq => ({ planche: true, w, h, cols, rows, eh, ev });
const RL = (w: number, h: number): FormatEtq => ({ planche: false, w, h, cols: 1, rows: 1, eh: 0, ev: 0 });

/** Formats de planche courants (pour créer un modèle). */
export const FORMATS_COURANTS: { label: string; f: FormatEtq }[] = [
  { label: "A4 · 65 étiquettes 38,1 × 21,2 (5 × 13)", f: A4(38.1, 21.2, 5, 13) },
  { label: "A4 · 44 étiquettes 48,5 × 25,4 (4 × 11)", f: A4(48.5, 25.4, 4, 11) },
  { label: "A4 · 40 étiquettes 52,5 × 29,7 (4 × 10)", f: A4(52.5, 29.7, 4, 10) },
  { label: "A4 · 33 étiquettes 70 × 25,4 (3 × 11)", f: A4(70, 25.4, 3, 11) },
  { label: "A4 · 24 étiquettes 70 × 37 (3 × 8)", f: A4(70, 37, 3, 8) },
  { label: "A4 · 21 étiquettes 70 × 42,3 (3 × 7)", f: A4(70, 42.3, 3, 7) },
  { label: "A4 · 16 étiquettes 105 × 37 (2 × 8)", f: A4(105, 37, 2, 8) },
  { label: "A4 · 14 étiquettes 105 × 42,4 (2 × 7)", f: A4(105, 42.4, 2, 7) },
  { label: "A4 · 8 étiquettes 105 × 74 (2 × 4)", f: A4(105, 74, 2, 4) },
  { label: "A4 · 1 affiche 210 × 297", f: A4(210, 297, 1, 1) },
  { label: "Rouleau 50 × 30", f: RL(50, 30) },
  { label: "Rouleau 40 × 25", f: RL(40, 25) },
  { label: "Rouleau 57 × 32", f: RL(57, 32) },
  { label: "Rouleau 22 × 12 (bijou)", f: RL(22, 12) },
];

const C = (...k: CleElement[]) => Object.fromEntries(k.map((x) => [x, true])) as Partial<Record<CleElement, boolean>>;

/** Modèles proposés par défaut. L'id « std-codebarre » reprend l'ancien réglage (planche 3 × 8 avec code-barres). */
export const MODELES_DEFAUT: ModeleEtq[] = [
  { id: "std-codebarre", nom: "Prix et code-barres · 70 × 37", format: A4(70, 37, 3, 8), contenu: C("libelle", "dims", "sku", "prix", "barre"), tailles: {}, align: "centre", defaut: true },
  { id: "std-prix", nom: "Prix simple · 52,5 × 29,7", format: A4(52.5, 29.7, 4, 10), contenu: C("libelle", "dims", "prix"), tailles: { libelle: 8, prix: 16 }, align: "centre", defaut: true },
  { id: "std-mini", nom: "Petite étiquette code-barres · 38 × 21", format: A4(38.1, 21.2, 5, 13), contenu: C("libelle", "prix", "barre"), tailles: { libelle: 5.5, prix: 8, barre: 42 }, align: "centre", defaut: true },
  { id: "std-promo", nom: "Promo prix barré · 70 × 42,3", format: A4(70, 42.3, 3, 7), contenu: C("bandeau", "libelle", "dims", "prixBarre", "prix"), tailles: { bandeau: 9, libelle: 9, prixBarre: 10, prix: 20 }, align: "centre", cadre: true, bandeau: "PROMO", defaut: true },
  { id: "std-dlc", nom: "Périssable avec DLC · 70 × 37", format: A4(70, 37, 3, 8), contenu: C("libelle", "prix", "prixKg", "dlc", "barre"), tailles: { libelle: 8.5, prix: 13, dlc: 8, barre: 30 }, align: "centre", defaut: true },
  { id: "std-rayon", nom: "Étiquette de rayon · 105 × 37", format: A4(105, 37, 2, 8), contenu: C("libelle", "dims", "marque", "sku", "prix", "prixKg", "barre"), tailles: { libelle: 11, prix: 24, barre: 30 }, align: "gauche", cadre: true, defaut: true },
  { id: "std-textile", nom: "Textile / bijou (rouleau) · 40 × 25", format: RL(40, 25), contenu: C("sku", "dims", "prix", "barre"), tailles: { prix: 10, barre: 40 }, align: "centre", defaut: true },
  { id: "std-rouleau", nom: "Rouleau prix et code-barres · 50 × 30", format: RL(50, 30), contenu: C("libelle", "prix", "barre"), tailles: {}, align: "centre", defaut: true },
  { id: "std-affiche", nom: "Affiche promo A4", format: A4(210, 297, 1, 1), contenu: C("bandeau", "libelle", "dims", "prixBarre", "prix", "prixKg"), tailles: { bandeau: 60, libelle: 44, dims: 24, prixBarre: 48, prix: 120, prixKg: 18 }, align: "centre", bandeau: "PROMO", defaut: true },
];

/** Taille automatique (pt) d'un élément selon la hauteur de l'étiquette. */
export function tailleAuto(k: CleElement, h: number): number {
  const p = h < 28;
  switch (k) {
    case "commerce": return p ? 5.5 : 6.5;
    case "libelle": return p ? 7 : 8.5;
    case "prix": return p ? 10 : 13;
    case "prixBarre": return p ? 7 : 9;
    case "bandeau": return p ? 6 : 8;
    case "barre": return 42;
    default: return p ? 6 : 7;
  }
}
export const taille = (m: ModeleEtq, k: CleElement) => (typeof m.tailles[k] === "number" && m.tailles[k]! > 0 ? m.tailles[k]! : tailleAuto(k, m.format.h));

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const dateFr = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");

/** Contenu de chaque champ (clé → HTML), dans l'ordre d'affichage. */
export function champsEtiquette(m: ModeleEtq, r: DonneeEtq, commerce: string): [CleElement | "code", string][] {
  const c = m.contenu;
  const promo = r.promoCents != null && r.promoCents < r.priceCents ? r.promoCents : null;
  const prix = promo ?? r.priceCents;
  const unite = r.poids ? " /kg" : "";
  const out: [CleElement | "code", string][] = [];
  if (c.bandeau && (promo != null || !c.prixBarre)) out.push(["bandeau", esc(m.bandeau || "PROMO")]);
  if (c.commerce) out.push(["commerce", esc(commerce)]);
  if (c.libelle) out.push(["libelle", esc(r.name.replace(r.dims, "").trim() || r.name)]);
  if (c.dims && r.dims) out.push(["dims", esc(r.dims)]);
  if (c.sku && r.sku) out.push(["sku", esc(r.sku)]);
  if (c.marque && r.marque) out.push(["marque", esc(r.marque)]);
  if (c.famille && r.famille) out.push(["famille", esc(r.famille)]);
  if (c.fournisseur && r.fournisseur) out.push(["fournisseur", esc(r.fournisseur)]);
  if (c.prixBarre && promo != null) out.push(["prixBarre", `<s>${esc(euros(r.priceCents) + unite)}</s>`]);
  if (c.prix) out.push(["prix", esc(euros(prix) + unite)]);
  if (c.prixKg && !r.poids && r.contenance && r.contenance > 0) out.push(["prixKg", `soit ${esc(euros(Math.round(prix / r.contenance)))} /kg`]);
  if (c.dlc) out.push(["dlc", r.dlc ? `À consommer avant le ${dateFr(r.dlc)}` : "DLC : ___/___/______"]);
  if (c.date) out.push(["date", new Date().toLocaleDateString("fr-FR")]);
  if (c.barre) { if (ean13Valide(r.code)) out.push(["barre", ean13Svg(r.code)]); else if (r.code) out.push(["code", esc(r.code)]); }
  return out;
}

/** Une étiquette en HTML. */
export function htmlEtiquette(m: ModeleEtq, r: DonneeEtq, commerce: string): string {
  const champs = champsEtiquette(m, r, commerce);
  if (m.libre) {
    const just = { gauche: "flex-start", centre: "center", droite: "flex-end" } as const;
    return `<div class="etq libre">${champs.map(([k, h]) => {
      const p = m.pos?.[k === "code" ? "barre" : k];
      if (!p) return "";
      const a = p.align ?? "centre";
      return `<div class="e-${k}" style="left:${p.x}mm;top:${p.y}mm;width:${p.w}mm;height:${p.h}mm;justify-content:${just[a]};text-align:${a === "gauche" ? "left" : a === "droite" ? "right" : "center"};${p.gras === true ? "font-weight:800;" : p.gras === false ? "font-weight:400;" : ""}">${h}</div>`;
    }).join("")}</div>`;
  }
  // Placement automatique : code article et marque sur la même ligne, famille et fournisseur aussi.
  const html: string[] = [];
  const get = (k: string) => champs.find((x) => x[0] === k)?.[1];
  for (const [k, h] of champs) {
    if (k === "marque" && get("sku")) continue;
    if (k === "fournisseur" && get("famille")) continue;
    if (k === "sku") { html.push(`<div class="e-sku">${[h, get("marque")].filter(Boolean).join(" · ")}</div>`); continue; }
    if (k === "famille") { html.push(`<div class="e-fournisseur">${[h, get("fournisseur")].filter(Boolean).join(" · ")}</div>`); continue; }
    if (k === "marque") { html.push(`<div class="e-sku">${h}</div>`); continue; }
    if (k === "fournisseur") { html.push(`<div class="e-fournisseur">${h}</div>`); continue; }
    html.push(k === "prixBarre" ? `<div class="e-prixBarre">${h}</div>` : `<div class="e-${k}">${h}</div>`);
  }
  return `<div class="etq">${html.join("")}</div>`;
}

const PT_MM = 0.3528;
/** Positions de départ du placement libre : les champs empilés comme en placement automatique. */
export function positionsDepart(m: ModeleEtq): Partial<Record<CleElement, PosChamp>> {
  const f = m.format;
  const cles = ELEMENTS.map((e) => e.key).filter((k) => m.contenu[k]);
  const hauteurs = cles.map((k) => (k === "barre" ? (f.h * taille(m, k)) / 100 : taille(m, k) * PT_MM * 1.25 * (k === "libelle" ? 2 : 1)));
  const marge = Math.min(2, f.h / 14);
  const dispo = f.h - 2 * marge;
  const total = hauteurs.reduce((a, b) => a + b, 0);
  const k = total > dispo ? dispo / total : 1;
  let y = marge + (total < dispo ? (dispo - total) / 2 : 0);
  const out: Partial<Record<CleElement, PosChamp>> = {};
  const r1 = (n: number) => Math.round(n * 10) / 10;
  cles.forEach((c, i) => {
    const h = hauteurs[i] * k;
    const w = c === "barre" ? f.w * 0.82 : f.w - 2 * Math.min(2.5, f.w / 16);
    out[c] = { x: r1((f.w - w) / 2), y: r1(y), w: r1(w), h: r1(h), align: m.align === "gauche" ? "gauche" : "centre" };
    y += h;
  });
  return out;
}

/** Marges réelles d'une planche (centrée si la marge n'est pas fixée). */
export function marges(f: FormatEtq) {
  const largeur = f.cols * f.w + (f.cols - 1) * f.eh;
  const hauteur = f.rows * f.h + (f.rows - 1) * f.ev;
  return { mg: f.mg ?? Math.max(0, (210 - largeur) / 2), mh: f.mh ?? Math.max(0, (297 - hauteur) / 2), largeur, hauteur, deborde: largeur > 210.5 || hauteur > 297.5 };
}

/** CSS d'un modèle ; prefixe limite les règles à un conteneur (aperçu à l'écran). */
export function cssModele(m: ModeleEtq, prefixe = ""): string {
  const f = m.format;
  const p = (s: string) => `${prefixe} ${s}`;
  const T = (k: CleElement) => taille(m, k);
  const gauche = m.align === "gauche";
  return `
    ${p(".planche")} { display: grid; grid-template-columns: repeat(${f.cols}, ${f.w}mm); grid-auto-rows: ${f.h}mm; column-gap: ${f.eh}mm; row-gap: ${f.ev}mm; }
    ${p(".etq")} { box-sizing: border-box; width: ${f.w}mm; height: ${f.h}mm; padding: ${Math.min(2, f.h / 14)}mm ${Math.min(2.5, f.w / 16)}mm; overflow: hidden; display: flex; flex-direction: column; align-items: ${gauche ? "flex-start" : "center"}; justify-content: center; text-align: ${gauche ? "left" : "center"}; font-family: Arial, Helvetica, sans-serif; color: #000; gap: .3mm; ${m.cadre ? "border: .3mm solid #000; border-radius: 1.5mm;" : ""} }
    ${p(".etq.vide")} { visibility: hidden; }
    ${p(".etq > div")} { line-height: 1.1; max-width: 100%; }
    ${p(".e-bandeau")} { font-size: ${T("bandeau")}pt; font-weight: 800; background: #000; color: #fff; padding: .2em .8em; border-radius: .3em; letter-spacing: .05em; }
    ${p(".e-commerce")} { font-size: ${T("commerce")}pt; text-transform: uppercase; letter-spacing: .3pt; }
    ${p(".e-libelle")} { font-size: ${T("libelle")}pt; font-weight: 700; max-height: 2.25em; overflow: hidden; }
    ${p(".e-dims")} { font-size: ${T("dims")}pt; }
    ${p(".e-sku")}, ${p(".e-code")} { font-size: ${T("sku")}pt; }
    ${p(".e-fournisseur")} { font-size: ${T("fournisseur")}pt; }
    ${p(".e-date")} { font-size: ${T("date")}pt; }
    ${p(".e-prixBarre")} { font-size: ${T("prixBarre")}pt; color: #444; }
    ${p(".e-prix")} { font-size: ${T("prix")}pt; font-weight: 800; }
    ${p(".e-prixKg")} { font-size: ${T("prixKg")}pt; }
    ${p(".e-dlc")} { font-size: ${T("dlc")}pt; font-weight: 700; }
    ${p(".e-barre")} { width: ${gauche ? 60 : 82}%; min-height: 0; flex: 0 1 auto; height: ${(f.h * T("barre")) / 100}mm; display: flex; }
    ${p(".e-barre svg")} { width: 100%; height: 100%; }
    ${p(".e-sku")}, ${p(".e-marque")} { font-size: ${T("sku")}pt; }
    ${p(".e-famille")} { font-size: ${T("famille")}pt; }
    ${p(".etq.libre")} { position: relative; display: block; padding: 0; }
    ${p(".etq.libre > div")} { position: absolute; display: flex; align-items: center; overflow: hidden; max-height: none; box-sizing: border-box; }
    ${p(".etq.libre > .e-barre")} { width: auto; }
  `;
}

/** Planches (une par page A4, ou une étiquette par page en rouleau). */
export function htmlPlanches(m: ModeleEtq, html: string[], debut = 1): string[] {
  const f = m.format;
  const parPage = f.planche ? f.cols * f.rows : 1;
  const vides = f.planche ? Math.max(0, Math.min(parPage - 1, debut - 1)) : 0;
  const tout = [...Array.from({ length: vides }, () => '<div class="etq vide"></div>'), ...html];
  const pages: string[] = [];
  for (let i = 0; i < tout.length; i += parPage) pages.push(`<div class="planche">${tout.slice(i, i + parPage).join("")}</div>`);
  return pages;
}

/** Document complet à imprimer. */
export function documentImpression(m: ModeleEtq, pages: string[]): string {
  const f = m.format;
  const { mg, mh } = marges(f);
  const page = f.planche
    ? `@page { size: A4; margin: 0; } .feuille { box-sizing: border-box; width: 210mm; height: 297mm; padding: ${mh}mm 0 0 ${mg}mm; overflow: hidden; break-after: page; }`
    : `@page { size: ${f.w}mm ${f.h}mm; margin: 0; } .feuille { break-after: page; }`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Étiquettes</title><style>body{margin:0} ${cssModele(m)} ${page} .feuille:last-child{break-after:auto}</style></head><body>${pages.map((p) => `<div class="feuille">${p}</div>`).join("")}<script>window.onload=function(){window.print();}<\/script></body></html>`;
}

/** Normalise un modèle lu en base. */
export function lireModele(x: unknown): ModeleEtq | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Partial<ModeleEtq>;
  if (!o.id || !o.nom || !o.format) return null;
  const n = (v: unknown, d: number, min = 0, max = 400) => (typeof v === "number" && isFinite(v) ? Math.min(max, Math.max(min, v)) : d);
  const f = o.format;
  return {
    id: String(o.id), nom: String(o.nom).slice(0, 80),
    format: { planche: f.planche !== false, w: n(f.w, 70, 5, 210), h: n(f.h, 37, 5, 297), cols: Math.round(n(f.cols, 1, 1, 12)), rows: Math.round(n(f.rows, 1, 1, 30)), eh: n(f.eh, 0, 0, 50), ev: n(f.ev, 0, 0, 50), ...(typeof f.mh === "number" ? { mh: n(f.mh, 0, 0, 100) } : {}), ...(typeof f.mg === "number" ? { mg: n(f.mg, 0, 0, 100) } : {}) },
    contenu: { ...(o.contenu ?? {}) }, tailles: { ...(o.tailles ?? {}) }, align: o.align === "gauche" ? "gauche" : "centre",
    cadre: !!o.cadre, bandeau: typeof o.bandeau === "string" ? o.bandeau.slice(0, 30) : undefined,
    libre: !!o.libre, pos: o.pos && typeof o.pos === "object" ? (o.pos as ModeleEtq["pos"]) : undefined,
  };
}
