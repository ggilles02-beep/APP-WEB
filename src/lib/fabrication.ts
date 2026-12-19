import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { addMovement } from "./stock";
import { chargerRecettes } from "./recettes";
import { convertir } from "./recettes-calc";

export type Besoin = { ingredientId: string; nom: string; qte: number; unite: string; stock: number | null };

/** Quantités d'ingrédients à sortir pour fabriquer `quantite` unités d'un article (perte de la fiche comprise), dans l'unité de chaque ingrédient. */
export async function besoinsDe(tenantId: string, productId: string, quantite: number): Promise<Besoin[]> {
  const r = await chargerRecettes(tenantId);
  const f = r.ficheDe.get(productId);
  if (!f) throw new Error("Cet article n'a pas de fiche technique.");
  const facteur = quantite / (f.rendement > 0 ? f.rendement : 1) / (1 - Math.min(Math.max(f.pertePct, 0), 95) / 100);
  return (r.lignesDe.get(f.id) ?? []).map((l) => {
    const ing = r.parProduit.get(l.ingredientId);
    const unite = r.uniteArticle(l.ingredientId);
    return { ingredientId: l.ingredientId, nom: ing?.name ?? "?", qte: Math.round(convertir(l.qte, l.unite || unite, unite) * facteur * 1000) / 1000, unite, stock: ing?.stock ?? null };
  });
}

export async function prochainNumero(tenantId: string): Promise<string> {
  const an = new Date().getFullYear();
  const [r] = await db.select({ n: sql<number>`coalesce(max(substring(number from '[0-9]+$')::int), 0)::int` }).from(schema.ordresFabrication).where(and(eq(schema.ordresFabrication.tenantId, tenantId), sql`number like ${"OF-" + an + "-%"}`));
  return `OF-${an}-${String((r?.n ?? 0) + 1).padStart(4, "0")}`;
}

/** Termine un ordre : sort les ingrédients, fait entrer le produit fini (produit moins pertes). Seuls les articles suivis en stock bougent. */
export async function terminerOrdre(tenantId: string, userId: string, id: string, produite: number, pertes: number) {
  const of = await db.query.ordresFabrication.findFirst({ where: and(eq(schema.ordresFabrication.id, id), eq(schema.ordresFabrication.tenantId, tenantId)) });
  if (!of) throw new Error("Ordre introuvable");
  if (of.statut !== "lance") throw new Error("Cet ordre n'est plus en cours.");
  if (!(produite >= 0) || !(pertes >= 0) || pertes > produite) throw new Error("Quantités incorrectes.");
  const besoins = await besoinsDe(tenantId, of.productId, of.quantite);
  await db.transaction(async (tx) => {
    const suivi = async (pid: string) => (await tx.select({ s: schema.products.stock }).from(schema.products).where(eq(schema.products.id, pid)))[0]?.s != null;
    for (const b of besoins) if (b.qte > 0 && (await suivi(b.ingredientId))) await addMovement({ tenantId, userId, productId: b.ingredientId, type: "sortie", quantity: b.qte, note: `Fabrication ${of.number}`, piece: of.number, motif: "Fabrication" }, tx);
    const net = produite - pertes;
    if (net > 0 && (await suivi(of.productId))) await addMovement({ tenantId, userId, productId: of.productId, type: "entree", quantity: net, note: `Fabrication ${of.number}${pertes ? ` (pertes ${pertes})` : ""}`, piece: of.number, motif: "Fabrication" }, tx);
    await tx.update(schema.ordresFabrication).set({ statut: "termine", quantiteProduite: produite, pertes, termineLe: new Date() }).where(eq(schema.ordresFabrication.id, id));
  });
}
