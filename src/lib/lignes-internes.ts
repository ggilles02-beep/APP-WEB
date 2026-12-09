import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { betweenDays } from "./periode";

// Lignes des mouvements internes : chaque ligne d'un mouvement exceptionnel (entrée ou sortie hors réception).
export type FiltresLignes = { from: string; to: string; type?: string; q?: string; motif?: string; par?: string; tri?: string; sens?: string };
export type LigneInterne = { id: string; date: Date; numero: string; productId: string; code: string; article: string; dimension: string; type: "entree" | "sortie"; quantite: number; stockApres: number | null; motif: string; commentaire: string; etablissement: string; par: string; valeurCents: number };

export const TRIS: Record<string, string> = { date: "Date", article: "Article", quantite: "Quantité", motif: "Motif", par: "Utilisateur" };

export async function lignesInternes(tenantId: string, f: FiltresLignes, motifs: string[]): Promise<LigneInterne[]> {
  const m = schema.stockMovements;
  const rows = await db
    .select({ m, name: schema.products.name, sku: schema.products.sku, variant: schema.products.variant, cost: schema.products.costCents, user: schema.users.name })
    .from(m)
    .innerJoin(schema.products, eq(schema.products.id, m.productId))
    .leftJoin(schema.users, eq(schema.users.id, m.userId))
    .where(and(eq(m.tenantId, tenantId), inArray(m.type, f.type === "entree" ? ["entree"] : f.type === "sortie" ? ["sortie"] : ["entree", "sortie"]), betweenDays(m.createdAt, f.from, f.to)))
    .limit(20000);
  const q = (f.q ?? "").trim().toLowerCase();
  let out = rows
    .filter((r) => !r.m.note?.startsWith("Réception "))
    .map((r): LigneInterne => {
      const note = r.m.note ?? "";
      const motif = r.m.motif ?? motifs.find((x) => note === x || note.startsWith(x + " — ")) ?? "";
      const commentaire = motif ? note.slice(motif.length).replace(/^ — /, "") : note;
      return {
        id: r.m.id, date: r.m.createdAt, numero: r.m.piece ?? "MI-" + r.m.id.slice(0, 8).toUpperCase(), productId: r.m.productId,
        code: r.sku ?? "", article: r.name, dimension: (r.variant?.values ?? []).join(" / "),
        type: r.m.type as "entree" | "sortie", quantite: r.m.quantity, stockApres: r.m.stockAfter,
        motif: motif || (r.m.type === "entree" ? "Entrée" : ""), commentaire, etablissement: r.m.etablissement ?? "", par: r.user ?? "",
        valeurCents: Math.round(r.m.quantity * (r.cost ?? 0)),
      };
    })
    .filter((l) => !q || [l.numero, l.code, l.article, l.dimension, l.commentaire].some((v) => v.toLowerCase().includes(q)))
    .filter((l) => !f.motif || l.motif === f.motif)
    .filter((l) => !f.par || l.par === f.par);
  const k = f.tri && TRIS[f.tri] ? f.tri : "date";
  const s = f.sens === "asc" ? 1 : -1;
  out = out.sort((a, b) => {
    const va = k === "date" ? a.date.getTime() : k === "quantite" ? a.quantite : (a[k as "article" | "motif" | "par"] ?? "");
    const vb = k === "date" ? b.date.getTime() : k === "quantite" ? b.quantite : (b[k as "article" | "motif" | "par"] ?? "");
    return (typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), "fr")) * s;
  });
  return out;
}
