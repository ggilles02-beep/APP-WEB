import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { createCategorie, updateCategorie } from "../../actions";

/** Fiche d'une catégorie d'articles (création ou modification), ouverte en fenêtre depuis la liste. */
export default async function FicheCategorie({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { tenant } = await requireManager();
  const { id } = await searchParams;
  const c = id ? await db.query.categories.findFirst({ where: and(eq(schema.categories.id, id), eq(schema.categories.tenantId, tenant.id)) }) : undefined;
  return (
    <>
      <h1>{c ? `Catégorie « ${c.name} »` : "Nouvelle catégorie"}</h1>
      <form action={c ? updateCategorie : createCategorie} className="card" style={{ maxWidth: 560 }}>
        {c && <input type="hidden" name="id" value={c.id} />}
        <div className="field"><label htmlFor="name">Nom</label><input id="name" name="name" defaultValue={c?.name} maxLength={40} required autoFocus /></div>
        <div className="field"><label htmlFor="color">Couleur de l&apos;onglet en caisse</label><input id="color" name="color" type="color" defaultValue={c?.color ?? "#0891b2"} style={{ width: 80, padding: 2, height: 44 }} /></div>
        {c && <label className="chk"><input type="checkbox" name="active" defaultChecked={c.active} /><span>Active (visible en caisse)</span></label>}
        <div className="soc-actions" style={{ marginTop: "1rem" }}>
          <button className="btn btn-primary">{c ? "Enregistrer" : "+ Créer"}</button>
          <Link className="btn" href="/app/parametres/categories">Annuler</Link>
        </div>
      </form>
    </>
  );
}
