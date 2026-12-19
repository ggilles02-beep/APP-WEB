import "server-only";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";

export const CHAMPS_IMPORT = [
  { key: "code", label: "Code article ou code-barres", requis: true },
  { key: "dimension", label: "Dimension (ex. M / Noir)", requis: false },
  { key: "quantite", label: "Quantité", requis: true },
  { key: "prix", label: "Prix d'achat HT", requis: false },
  { key: "fournisseur", label: "Fournisseur", requis: false },
  { key: "bon", label: "N° de bon de livraison", requis: false },
] as const;
export type ChampImport = (typeof CHAMPS_IMPORT)[number]["key"];
export type Correspondance = Partial<Record<ChampImport, number>>; // index de colonne
export type LigneVerifiee = { n: number; code: string; dimension: string; qte: number; prixCents: number | null; fournisseur: string; bon: string; productId?: string; article?: string; erreur?: string };

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
/** Devine la colonne de chaque champ d'après l'en-tête. */
export function devinerCorrespondance(entetes: string[]): Correspondance {
  const h = entetes.map(norm);
  const cherche = (...mots: string[]) => { const i = h.findIndex((x) => mots.some((m) => x === m || x.includes(m))); return i >= 0 ? i : undefined; };
  return {
    code: cherche("code barre", "ean", "gencod", "code article", "reference", "code", "ref"),
    dimension: cherche("dimension", "taille couleur", "declinaison", "variante"),
    quantite: cherche("quantite", "qte", "qty", "quantity"),
    prix: cherche("prix achat", "prix d achat", "pa ht", "prix", "cout"),
    fournisseur: cherche("fournisseur", "supplier"),
    bon: cherche("bon de livraison", "bl", "n bon", "bon", "livraison"),
  };
}

const num = (v: string) => { const n = Number(v.replace(/\s/g, "").replace(",", ".")); return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : NaN; };

/** Vérifie chaque ligne : article trouvé (code-barres, ou code + dimension), quantité, prix, fournisseur. */
export async function verifierLignes(tenantId: string, lignes: string[][], c: Correspondance, defauts: { fournisseur: string; bon: string }): Promise<LigneVerifiee[]> {
  const prods = await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenantId)), columns: { id: true, name: true, sku: true, variant: true, profile: true, parentId: true, stock: true, active: true } });
  const parents = new Set(prods.map((p) => p.parentId).filter(Boolean));
  const parEan = new Map<string, typeof prods[number]>();
  const parCode = new Map<string, typeof prods>();
  for (const p of prods) {
    const ean = typeof p.profile.codeBarre === "string" ? p.profile.codeBarre.trim() : "";
    if (ean) parEan.set(ean, p);
    if (p.sku) { const k = p.sku.trim().toLowerCase(); parCode.set(k, [...(parCode.get(k) ?? []), p]); }
  }
  const cell = (l: string[], k: ChampImport) => (c[k] === undefined ? "" : String(l[c[k]!] ?? "").trim());
  return lignes.map((l, i): LigneVerifiee => {
    const code = cell(l, "code"), dimension = cell(l, "dimension");
    const qte = num(cell(l, "quantite"));
    const prixTxt = cell(l, "prix");
    const prixN = prixTxt ? num(prixTxt.replace(/€/g, "")) : NaN;
    const prixCents = prixTxt && Number.isFinite(prixN) && prixN >= 0 ? Math.round(prixN * 100) : null;
    const out: LigneVerifiee = { n: i + 2, code, dimension, qte, prixCents, fournisseur: cell(l, "fournisseur") || defauts.fournisseur, bon: cell(l, "bon") || defauts.bon };
    if (!code) return { ...out, erreur: "Code article vide" };
    let p = parEan.get(code);
    if (!p) {
      const cands = (parCode.get(code.toLowerCase()) ?? []).filter((x) => !parents.has(x.id));
      if (dimension) {
        const d = norm(dimension);
        p = cands.find((x) => norm((x.variant?.values ?? []).join(" ")) === d);
      } else p = cands.length === 1 ? cands[0] : undefined;
      if (!p) return { ...out, erreur: cands.length > 1 && !dimension ? "Article à dimensions : indique la dimension" : cands.length ? `Dimension « ${dimension} » inconnue pour ${code}` : "Article inconnu" };
    }
    if (parents.has(p.id)) return { ...out, erreur: "Article générique : importe ses articles dimensionnés" };
    if (p.stock == null) return { ...out, erreur: "Article sans suivi de stock" };
    if (!Number.isFinite(qte) || qte <= 0) return { ...out, productId: p.id, article: p.name, erreur: "Quantité invalide" };
    if (prixTxt && out.prixCents == null) return { ...out, productId: p.id, article: p.name, erreur: "Prix invalide" };
    if (!out.fournisseur) return { ...out, productId: p.id, article: p.name, erreur: "Fournisseur manquant" };
    const dims = (p.variant?.values ?? []).join(" / ");
    return { ...out, productId: p.id, article: dims && !p.name.includes(dims) ? `${p.name} ${dims}` : p.name };
  });
}
