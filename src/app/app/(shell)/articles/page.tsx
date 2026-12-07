import Link from "next/link";
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { PRODUCT_TYPES, formatVat } from "@/lib/metiers";
import { CustomFieldInputs } from "@/components/CustomFieldInputs";
import { saveProduct } from "./actions";
import { soc, socBool } from "@/lib/societe";

export default async function ArticlesPage({
  searchParams,
}: {
  searchParams: Promise<{ edit?: string }>;
}) {
  const { user, tenant } = await requireRight("gestion");
  const { edit } = await searchParams;
  const settings = tenant.settings;
  const isManager = user.role === "gerant";

  const cats = await db.query.categories.findMany({
    where: eq(schema.categories.tenantId, tenant.id),
    orderBy: asc(schema.categories.position),
  });
  const prods = await db.query.products.findMany({
    where: eq(schema.products.tenantId, tenant.id),
    orderBy: asc(schema.products.name),
  });
  const editing =
    edit && edit !== "new"
      ? await db.query.products.findFirst({
          where: and(eq(schema.products.id, edit), eq(schema.products.tenantId, tenant.id)),
        })
      : undefined;
  const catName = (id: string | null) => cats.find((c) => c.id === id)?.name ?? "—";

  return (
    <>
      <div className={`row ${edit ? "hors-fenetre" : ""}`}>
        <h1>Articles</h1>
        <span className="spacer" />
        {isManager && (
          <Link className="btn btn-primary" href="/app/articles?edit=new">+ Nouvel article</Link>
        )}
      </div>

      {isManager && edit && (
        <form action={saveProduct} className="card" style={{ marginBottom: "1.5rem" }}>
          <h2 style={{ marginTop: 0 }}>{editing ? `Modifier « ${editing.name} »` : "Nouvel article"}</h2>
          <input type="hidden" name="id" value={editing?.id ?? ""} />
          <div className="grid2">
            <div className="field">
              <label>Nom</label>
              <input name="name" required defaultValue={editing?.name} />
            </div>
            <div className="field">
              <label>Type</label>
              <select name="type" defaultValue={editing?.type}>
                {settings.productTypes.map((t) => (
                  <option key={t} value={t}>{PRODUCT_TYPES[t]}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Prix TTC (€) — au kg pour un produit au poids</label>
              <input name="price" required inputMode="decimal" defaultValue={editing ? (editing.priceCents / 100).toFixed(2).replace(".", ",") : ""} />
            </div>
            <div className="field">
              <label>Prix d&apos;achat HT (€) — pour la marge et la valorisation</label>
              <input name="cost" inputMode="decimal" required={socBool(settings, "articles", "prixAchatObligatoire")} defaultValue={editing?.costCents != null ? (editing.costCents / 100).toFixed(2).replace(".", ",") : ""} />
            </div>
            <div className="field">
              <label>TVA</label>
              <select name="vatRate" defaultValue={editing?.vatRate ?? (Number(soc(settings, "defaut", "tva")) || undefined)}>
                {settings.vatRates.map((r) => (
                  <option key={r} value={r}>{formatVat(r)}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Catégorie</label>
              <select name="categoryId" defaultValue={editing?.categoryId ?? ""}>
                <option value="">— Aucune —</option>
                {cats.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}{c.active ? "" : " (désactivée)"}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Référence{socBool(settings, "articles", "codeAuto") && !editing ? " (vide = numéro automatique)" : ""}</label>
              <input name="sku" defaultValue={editing?.sku ?? ""} required={socBool(settings, "articles", "referenceObligatoire") && !socBool(settings, "articles", "codeAuto")} />
            </div>
            {settings.modules.stock && (
              <div className="field">
                <label>Stock (laisser vide = pas de suivi)</label>
                <input name="stock" inputMode="decimal" defaultValue={editing?.stock ?? ""} />
              </div>
            )}
          </div>
          <CustomFieldInputs fields={settings.productFields} values={editing?.attributes ?? {}} />
          <label className="row" style={{ fontWeight: 400 }}>
            <input type="checkbox" name="active" defaultChecked={editing?.active ?? true} /> Visible en caisse
          </label>
          <div className="row" style={{ marginTop: "1rem" }}>
            <button className="btn btn-primary">Enregistrer</button>
            <Link className="btn" href="/app/articles">Annuler</Link>
          </div>
        </form>
      )}

      <table className={`list ${edit ? "hors-fenetre" : ""}`}>
        <thead>
          <tr>
            <th>Article</th>
            <th>Catégorie</th>
            <th>Type</th>
            {settings.productFields.slice(0, 2).map((f) => <th key={f.key}>{f.label}</th>)}
            <th className="num">TVA</th>
            <th className="num">Prix TTC</th>
            {settings.modules.stock && <th className="num">Stock</th>}
          </tr>
        </thead>
        <tbody>
          {prods.map((p) => (
            <tr key={p.id} style={{ opacity: p.active ? 1 : 0.5 }}>
              <td>{isManager ? <Link href={`/app/articles?edit=${p.id}`}>{p.name}</Link> : p.name}</td>
              <td>{catName(p.categoryId)}</td>
              <td><span className="badge">{PRODUCT_TYPES[p.type as keyof typeof PRODUCT_TYPES] ?? p.type}</span></td>
              {settings.productFields.slice(0, 2).map((f) => <td key={f.key}>{String(p.attributes[f.key] ?? "")}</td>)}
              <td className="num">{formatVat(p.vatRate)}</td>
              <td className="num">{euros(p.priceCents)}{p.type === "poids" ? " /kg" : ""}</td>
              {settings.modules.stock && <td className="num">{p.stock ?? "—"}</td>}
            </tr>
          ))}
          {!prods.length && <tr><td colSpan={8} className="muted">Aucun article pour l&apos;instant.</td></tr>}
        </tbody>
      </table>

      {isManager && (
        <p className="muted" style={{ marginTop: "1.2rem" }}>
          Les catégories se créent et se modifient dans <a href="/app/parametres/categories">Paramètres &gt; Catégories</a>.
        </p>
      )}
    </>
  );
}
