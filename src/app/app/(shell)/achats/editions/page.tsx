import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { knownSuppliers } from "@/lib/achats";
import { bornes } from "@/lib/analyses";
import { PiecesListe } from "../PiecesListe";

/** Éditions des achats (GYL 10 déc.) : toutes les pièces d'achat (toutes natures) avec leur aperçu, puis journaux et étiquettes. */
export default async function EditionsAchats({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant } = await requireRight("gestion");
  const [suppliers, receptions] = await Promise.all([
    knownSuppliers(tenant.id),
    db.query.receptions.findMany({ where: eq(schema.receptions.tenantId, tenant.id), orderBy: desc(schema.receptions.number), limit: 200, columns: { id: true, number: true, supplier: true } }),
  ]);
  const pad = (n: number) => String(n).padStart(5, "0");
  const { from, to } = bornes("mois");
  const four = (id: string) => (
    <div className="field"><label htmlFor={id}>Fournisseur</label><select id={id} name="fournisseur" defaultValue=""><option value="">Tous</option>{suppliers.map((s) => <option key={s}>{s}</option>)}</select></div>
  );
  const autres = (
    <div className="ach-editions ach-editions-bas">
      <form className="card" action="/app/achats/imprimer" target="_blank">
        <h3>Journal des achats</h3>
        <input type="hidden" name="doc" value="journal" />
        <div className="form-grid"><div className="field"><label htmlFor="e-du">Du</label><input id="e-du" type="date" name="du" defaultValue={from} /></div><div className="field"><label htmlFor="e-au">Au</label><input id="e-au" type="date" name="au" defaultValue={to} /></div></div>
        {four("e-four1")}
        <button className="btn btn-primary">Imprimer</button>
      </form>
      <form className="card" action="/app/achats/imprimer" target="_blank">
        <h3>Commandes en attente (reliquats)</h3>
        <input type="hidden" name="doc" value="reliquats" />
        {four("e-four2")}
        <button className="btn btn-primary">Imprimer</button>
      </form>
      <form className="card" action="/app/articles/etiquettes">
        <h3>Étiquettes d&apos;une réception</h3>
        <input type="hidden" name="depuis" value="achat" />
        <div className="field"><label htmlFor="e-etq">Réception</label>
          <select id="e-etq" name="reception" required>{receptions.map((r) => <option key={r.id} value={r.number}>R{pad(r.number)} — {r.supplier}</option>)}</select></div>
        <button className="btn btn-primary" disabled={!receptions.length}>Étiquettes</button>
      </form>
    </div>
  );
  return <PiecesListe mode="editions" searchParams={searchParams} apres={autres} />;
}
