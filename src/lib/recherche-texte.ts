const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
/** Vrai si le texte contient le motif, sans tenir compte des accents ni de la casse (recherche assistée). */
export const contient = (texte: string | null | undefined, motif: string) => norm(texte ?? "").includes(norm(motif));
