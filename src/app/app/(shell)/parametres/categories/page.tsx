import { asc, count, eq } from "drizzle-orm";
import { ArrowDown, ArrowUp } from "lucide-react";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { createCategorie, deleteCategorie, moveCategorie, updateCategorie } from "../actions";

export default async function Categories({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { tenant } = await requireManager();
  const { ok, err } = await searchParams;
  const cats = await db.query.categories.findMany({ where: eq(schema.categories.tenantId, tenant.id), orderBy: asc(schema.categories.position) });
  const used = await db
    .select({ id: schema.products.categoryId, n: count() })
    .from(schema.products)
    .where(eq(schema.products.tenantId, tenant.id))
    .groupBy(schema.products.categoryId);
  const nb = (id: string) => used.find((u) => u.id === id)?.n ?? 0;

  return (
    <>
      <h1>Catégories d&apos;articles</h1>
      <p className="muted" style={{ marginTop: "-.6rem", maxWidth: 760 }}>
        Les catégories forment la rangée d&apos;onglets de l&apos;écran de vente, dans l&apos;ordre ci-dessous. Une catégorie désactivée n&apos;apparaît plus
        en caisse (ses articles restent dans « Tout »). On ne peut supprimer qu&apos;une catégorie sans article.
      </p>
      {ok && <p className="ok">✅ Enregistré</p>}
      {err === "utilisee" && <p className="error">Cette catégorie contient des articles : déplace-les ou désactive-la plutôt.</p>}
      {err === "nom" && <p className="error">Donne un nom à la catégorie.</p>}

      <table className="list" style={{ marginBottom: "1.4rem" }}>
        <thead><tr><th>Ordre</th><th>Catégorie</th><th>Couleur</th><th>Active</th><th className="num">Articles</th><th /><th /></tr></thead>
        <tbody>
          {cats.map((c, i) => {
            const fid = `cat-${c.id}`;
            return (
              <tr key={c.id} style={c.active ? undefined : { opacity: .6 }}>
                <td style={{ whiteSpace: "nowrap" }}>
                  <form action={moveCategorie} style={{ display: "inline" }}>
                    <input type="hidden" name="id" value={c.id} /><input type="hidden" name="dir" value="up" />
                    <button className="icon-btn" disabled={i === 0} aria-label="Monter"><ArrowUp size={18} /></button>
                  </form>
                  <form action={moveCategorie} style={{ display: "inline" }}>
                    <input type="hidden" name="id" value={c.id} /><input type="hidden" name="dir" value="down" />
                    <button className="icon-btn" disabled={i === cats.length - 1} aria-label="Descendre"><ArrowDown size={18} /></button>
                  </form>
                </td>
                <td><input form={fid} name="name" defaultValue={c.name} maxLength={40} aria-label="Nom" /></td>
                <td style={{ width: 80 }}><input form={fid} name="color" type="color" defaultValue={c.color} style={{ padding: 2, height: 44 }} aria-label="Couleur" /></td>
                <td><input form={fid} name="active" type="checkbox" defaultChecked={c.active} aria-label="Active" /></td>
                <td className="num">{nb(c.id)}</td>
                <td>
                  <form id={fid} action={updateCategorie}>
                    <input type="hidden" name="id" value={c.id} />
                    <button className="btn">Enregistrer</button>
                  </form>
                </td>
                <td className="num">
                  <form action={deleteCategorie}>
                    <input type="hidden" name="id" value={c.id} />
                    <button className="btn btn-danger" disabled={nb(c.id) > 0} title={nb(c.id) > 0 ? "Contient des articles" : "Supprimer"}>Supprimer</button>
                  </form>
                </td>
              </tr>
            );
          })}
          {!cats.length && <tr><td colSpan={7} className="muted">Aucune catégorie.</td></tr>}
        </tbody>
      </table>

      <form action={createCategorie} className="card row" style={{ maxWidth: 640, alignItems: "flex-end" }}>
        <div className="field" style={{ flex: 1, margin: 0 }}>
          <label htmlFor="name">Nouvelle catégorie</label>
          <input id="name" name="name" placeholder="ex. Boissons chaudes" maxLength={40} required />
        </div>
        <div className="field" style={{ margin: 0 }}>
          <label htmlFor="color">Couleur</label>
          <input id="color" name="color" type="color" defaultValue="#0891b2" style={{ width: 64, padding: 2, height: 44 }} />
        </div>
        <button className="btn btn-primary">+ Créer</button>
      </form>
    </>
  );
}
