import Link from "next/link";
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { saveCommercial } from "../actions";

/** Fiche d'un commercial (vendeur). */
export default async function FicheCommercial({ searchParams }: { searchParams: Promise<{ id?: string; err?: string }> }) {
  const { tenant } = await requireManager();
  const { id, err } = await searchParams;
  const v = id ? await db.query.vendeurs.findFirst({ where: and(eq(schema.vendeurs.id, id), eq(schema.vendeurs.tenantId, tenant.id)) }) : undefined;
  const [users, pris] = await Promise.all([
    db.query.users.findMany({ where: eq(schema.users.tenantId, tenant.id), orderBy: asc(schema.users.name) }),
    db.query.vendeurs.findMany({ where: eq(schema.vendeurs.tenantId, tenant.id), columns: { userId: true, id: true } }),
  ]);
  const occupes = new Set(pris.filter((p) => p.userId && p.id !== v?.id).map((p) => p.userId));
  return (
    <>
      <h1>{v ? v.name : "Nouveau commercial"}</h1>
      {err === "nom" && <p className="error">Le nom est obligatoire.</p>}
      <form action={saveCommercial} className="card" style={{ maxWidth: 640 }}>
        {v && <input type="hidden" name="id" value={v.id} />}
        <div className="grid2">
          <div className="field"><label>Nom</label><input name="name" defaultValue={v?.name} required autoFocus /></div>
          <div className="field"><label>Code</label><input name="code" className="court" defaultValue={v?.code} maxLength={10} style={{ width: "8rem" }} /></div>
          <div className="field">
            <label>Utilisateur rattaché</label>
            <select name="userId" defaultValue={v?.userId ?? ""}>
              <option value="">Aucun</option>
              {users.filter((u) => !occupes.has(u.id)).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </div>
        </div>
        {v && <label className="chk"><input type="checkbox" name="active" defaultChecked={v.active} /><span>Actif</span></label>}
        <div className="soc-actions" style={{ marginTop: "1rem" }}>
          <button className="btn btn-primary">Enregistrer</button>
          <Link className="btn" href="/app/data/commerciaux">Annuler</Link>
        </div>
      </form>
    </>
  );
}
