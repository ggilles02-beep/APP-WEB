import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { taxesNature } from "@/lib/taxes-pieces";
import { calculPied } from "@/lib/pied";
import { TYPES_FRAIS_DEFAUT, type FraisRevient, type LigneRevient } from "@/lib/revient";

type Rec = typeof schema.receptions.$inferSelect;

/** Lignes de la réception avec code, poids (fiche article, en kg) et éco-participation. */
export async function lignesRevient(tenantId: string, rec: Rec): Promise<LigneRevient[]> {
  const ids = [...new Set(rec.lines.map((l) => l.productId))];
  const prods = ids.length ? await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenantId), inArray(schema.products.id, ids)), columns: { id: true, sku: true, profile: true, parentId: true } }) : [];
  const pm = new Map(prods.map((p) => [p.id, p]));
  const poidsDe = (v: unknown) => { const x = Number(String(v ?? "").replace(",", ".")); return Number.isFinite(x) && x > 0 ? x : 0; };
  return rec.lines.map((l, i) => {
    const p = pm.get(l.productId);
    return { cle: String(i), productId: l.productId, name: l.name, sku: p?.sku ?? null, qty: l.qty, paCents: l.unitCostCents ?? 0, ecoCents: l.ecoCents ?? 0, poids: poidsDe(p?.profile?.poids) };
  });
}

/** Remise de pied et éco-participation, si elles entrent dans le revient (Paramètres › Documents › Bon de réception). */
export function optionsRevient(company: Record<string, unknown> | undefined, rec: Rec) {
  const tx = taxesNature(company, "reception");
  return { remisePct: rec.pied?.remisePct ?? 0, eco: tx.eco.revient };
}

/** Frais proposés : dernier calcul, sinon types paramétrés, préremplis avec le port, les frais et les taxes du pied de la réception. */
export function fraisInitiaux(company: Record<string, unknown> | undefined, rec: Rec): FraisRevient[] {
  if (rec.revient?.frais?.length) return rec.revient.frais.map((f) => ({ label: f.label, cents: f.cents, methode: (f.methode as FraisRevient["methode"]) ?? "valeur" }));
  const types = Array.isArray(company?.typesFrais) && (company!.typesFrais as unknown[]).length ? (company!.typesFrais as string[]) : TYPES_FRAIS_DEFAUT;
  const tx = taxesNature(company, "reception");
  const bases = new Map<number, number>([[0, rec.lines.reduce((a, l) => a + Math.round(l.qty * (l.unitCostCents ?? 0)), 0)]]);
  const c = calculPied([...bases.entries()], rec.pied ?? {});
  const pre: Record<string, number> = {};
  if (c.port && tx.port.revient) pre["Transport"] = c.port;
  if (c.frais.frais && tx.frais.revient) pre["Autres frais"] = c.frais.frais;
  if (c.frais.taxes && tx.taxes.revient) pre["Douane"] = c.frais.taxes;
  return types.map((t) => ({ label: t, cents: pre[t] ?? 0, methode: "valeur" as const }));
}
