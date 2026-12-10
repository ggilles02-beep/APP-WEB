import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { lotsEtiquettes } from "@/lib/etiquettes-file";
import { lotsDlc } from "@/lib/dlc";
import { EtiquettesForm, type EtqRow } from "./EtiquettesForm";

export default async function EtiquettesPage({ searchParams }: { searchParams: Promise<{ reception?: string; depuis?: string }> }) {
  const { tenant } = await requireManager();
  const sp = await searchParams;
  const [prods, lots, modeles, dlcs] = await Promise.all([
    db.query.products.findMany({ where: eq(schema.products.tenantId, tenant.id), orderBy: asc(schema.products.name) }),
    lotsEtiquettes(tenant.id),
    db.query.preferences.findFirst({ where: and(eq(schema.preferences.tenantId, tenant.id), eq(schema.preferences.userId, ""), eq(schema.preferences.cle, "etiquettes_modeles")) }),
    lotsDlc(tenant.id, tenant.settings).catch(() => []),
  ]);
  // DLC imprimée : la plus proche parmi les lots encore en stock.
  const dlcDe = new Map<string, string>();
  for (const l of dlcs) if (l.dlc && l.restant > 0 && (!dlcDe.has(l.productId) || l.dlc < dlcDe.get(l.productId)!)) dlcDe.set(l.productId, l.dlc);
  const parents = new Set(prods.filter((p) => p.parentId).map((p) => p.parentId));
  const byId = new Map(prods.map((p) => [p.id, p]));
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  // Une étiquette par article vendable : article simple ou article dimensionné (pas le générique lui-même).
  const rows: EtqRow[] = prods
    .filter((p) => !parents.has(p.id))
    .map((p) => {
      const par = p.parentId ? byId.get(p.parentId)?.profile ?? {} : {};
      const pr = (k: string) => str(p.profile[k]) || str(par[k]);
      const poids = Number(p.profile.poids ?? par.poids);
      return {
        id: p.id,
        sku: p.sku ?? "",
        name: p.name,
        dims: (p.variant?.values ?? []).join(" / "),
        code: str(p.profile.codeBarre) || str(p.attributes.code_barre),
        priceCents: p.priceCents,
        poids: p.type === "poids",
        stock: p.stock,
        famille: pr("famille"),
        fournisseur: pr("fournisseur"),
        marque: pr("marque") || str(p.attributes.marque),
        active: p.active,
        dlc: dlcDe.get(p.id) ?? null,
        contenance: poids > 0 ? poids : null,
      };
    });
  const n = Number(sp.reception);
  // Réception choisie sans lot en attente (déjà imprimé, ou option désactivée) : lot refait depuis ses lignes.
  if (Number.isInteger(n) && n > 0 && !lots.some((l) => l.reception === n)) {
    const r = await db.query.receptions.findFirst({ where: and(eq(schema.receptions.tenantId, tenant.id), eq(schema.receptions.number, n)) });
    if (r) {
      const q = new Map<string, number>();
      for (const l of r.lines) if (l.qty > 0) q.set(l.productId, (q.get(l.productId) ?? 0) + (byId.get(l.productId)?.type === "poids" ? 1 : Math.ceil(l.qty)));
      lots.unshift({ reception: n, date: r.createdAt.toISOString(), fournisseur: r.supplier, lignes: [...q].map(([id, qte]) => ({ id, qte: Math.min(999, qte) })) });
    }
  }
  return (
    <>
      <div className="row"><h1>Étiquettes articles</h1></div>
      <EtiquettesForm rows={rows} commerce={tenant.name} modelesEntreprise={modeles?.valeur ?? []} lots={lots} reception={Number.isInteger(n) && n > 0 ? n : undefined} gerant />
    </>
  );
}
