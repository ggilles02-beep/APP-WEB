/** Lecture des quantités affectées envoyées par AffectationLignes. */
export function lireAffectation(f: FormData, nomQte: string, nomPrix?: string) {
  const n = (v: unknown) => { const x = Number(String(v ?? "").replace(/\s/g, "").replace(",", ".")); return Number.isFinite(x) && x > 0 ? Math.round(x * 1000) / 1000 : 0; };
  const out = new Map<string, { qte: number; prixCents: number | null }>();
  for (const cle of f.getAll("cle").map(String)) {
    const qte = n(f.get(`${nomQte}_${cle}`));
    if (!qte) continue;
    const p = nomPrix ? String(f.get(`${nomPrix}_${cle}`) ?? "").trim() : "";
    const pn = p ? Number(p.replace(/\s/g, "").replace(",", ".").replace("€", "")) : NaN;
    out.set(cle, { qte, prixCents: Number.isFinite(pn) && pn >= 0 ? Math.round(pn * 100) : null });
  }
  return out;
}
