import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { EtiquettesForm, type EtqRow } from "./EtiquettesForm";

export default async function EtiquettesPage() {
  const { tenant } = await requireManager();
  const prods = await db.query.products.findMany({ where: eq(schema.products.tenantId, tenant.id), orderBy: asc(schema.products.name) });
  const parents = new Set(prods.filter((p) => p.parentId).map((p) => p.parentId));
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  // Une étiquette par article vendable : article simple ou article dimensionné (pas le générique lui-même).
  const rows: EtqRow[] = prods
    .filter((p) => !parents.has(p.id))
    .map((p) => ({
      id: p.id,
      sku: p.sku ?? "",
      name: p.name,
      dims: (p.variant?.values ?? []).join(" / "),
      code: str(p.profile.codeBarre) || str(p.attributes.code_barre),
      priceCents: p.priceCents,
      poids: p.type === "poids",
      stock: p.stock,
      famille: str(p.profile.famille),
      fournisseur: str(p.profile.fournisseur),
      marque: str(p.profile.marque) || str(p.attributes.marque),
      active: p.active,
    }));
  return (
    <>
      <div className="row"><h1>Étiquettes articles</h1></div>
      <p className="muted" style={{ margin: "-.3rem 0 .5rem", fontSize: ".84rem" }}>
        Choisis les articles à la demande, par famille ou par fournisseur, règle les quantités et le modèle, vérifie l&apos;aperçu puis imprime.
      </p>
      <EtiquettesForm rows={rows} commerce={tenant.name} />
    </>
  );
}
