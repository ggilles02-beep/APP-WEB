// Référencement d'un article chez plusieurs fournisseurs (GYL 10 déc.) : par fournisseur, référence, prix d'achat
// (repris de profile.tarifsAchat, déjà utilisé par les tarifs d'achat), codes-barres propres et conditionnement.
// Tous les codes des fournisseurs sont aussi recopiés dans profile.autresCodes : la caisse, la recherche
// et la saisie des pièces retrouvent l'article par n'importe lequel d'entre eux sans autre changement.

export type Reference = { fournisseur: string; ref: string; paCents: number | null; codes: string[]; condit: number | null };
type Prof = Record<string, unknown>;

const json = (v: unknown) => { try { const t = typeof v === "string" ? JSON.parse(v) : null; return t && typeof t === "object" ? (t as Record<string, unknown>) : {}; } catch { return {}; } };
export const decouperCodes = (s: string) => s.split(/[\s,;]+/).map((c) => c.trim()).filter(Boolean);

/** Fournisseurs référencés : union des tarifs d'achat et des codes fournisseurs ; le fournisseur principal en premier. */
export function lireReferences(p: Prof): Reference[] {
  const tarifs = json(p.tarifsAchat) as Record<string, { ref?: string; paCents?: number | null }>;
  const codes = json(p.codesFournisseurs) as Record<string, { codes?: string[]; condit?: number | null }>;
  const principal = typeof p.fournisseur === "string" ? p.fournisseur.trim() : "";
  const noms = [...new Set([...(principal ? [principal] : []), ...Object.keys(tarifs), ...Object.keys(codes)])];
  return noms.map((f) => ({ fournisseur: f, ref: tarifs[f]?.ref ?? "", paCents: tarifs[f]?.paCents ?? null, codes: Array.isArray(codes[f]?.codes) ? codes[f]!.codes! : [], condit: codes[f]?.condit ?? null }));
}

/** Codes saisis à la main sans fournisseur : autresCodes moins les codes des fournisseurs. */
export function codesLibres(p: Prof): string[] {
  const four = new Set(lireReferences(p).flatMap((r) => r.codes));
  return decouperCodes(typeof p.autresCodes === "string" ? p.autresCodes : "").filter((c) => !four.has(c));
}

/** Champs du profil à enregistrer pour un référencement donné. */
export function profilReferences(refs: Reference[], libres: string[]) {
  const tarifs: Record<string, { ref?: string; paCents: number | null }> = {};
  const codes: Record<string, { codes: string[]; condit?: number }> = {};
  for (const r of refs) {
    if (r.ref || r.paCents != null) tarifs[r.fournisseur] = { ref: r.ref || undefined, paCents: r.paCents };
    if (r.codes.length || r.condit) codes[r.fournisseur] = { codes: r.codes, ...(r.condit ? { condit: r.condit } : {}) };
  }
  const tous = [...new Set([...libres, ...refs.flatMap((r) => r.codes)])];
  return {
    tarifsAchat: Object.keys(tarifs).length ? JSON.stringify(tarifs) : null,
    codesFournisseurs: Object.keys(codes).length ? JSON.stringify(codes) : null,
    autresCodes: tous.length ? tous.join(" ") : null,
  };
}

/** Pour la saisie des pièces d'achat : prix et référence de chaque fournisseur. */
export function tarifsParFournisseur(p: Prof) {
  const out: Record<string, { pa: number | null; ref: string }> = {};
  for (const r of lireReferences(p)) out[r.fournisseur] = { pa: r.paCents, ref: r.ref };
  return out;
}
