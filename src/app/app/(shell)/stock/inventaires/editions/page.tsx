import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { INV_STATUS, ref } from "@/lib/achats";
import { editerInventaire } from "../../achats-actions";
import { METHODES_VALO } from "@/lib/valorisation";
import { articleRows } from "@/lib/recherche";
import { CriteresInventaire } from "@/components/CriteresInventaire";

/** Éditions des inventaires (GYL 12 déc.) : feuille de comptage, état des écarts, valorisation. */
export default async function EditionsInventaires({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant } = await requireRight("gestion");
  const sp = await searchParams;
  const rows = await db.query.inventories.findMany({ where: eq(schema.inventories.tenantId, tenant.id), orderBy: desc(schema.inventories.number), limit: 200 });
  const { rows: articles, conf } = await articleRows(tenant.id, tenant.settings, tenant.metier);
  return (
    <>
      <h1>Éditions des inventaires</h1>
      {sp.err === "vide" && <p className="error">Aucune ligne ne répond à ces critères.</p>}
      {sp.err === "choix" && <p className="error">Choisis un inventaire et une édition.</p>}
      <form action={editerInventaire} className="card inv-fen" style={{ maxWidth: 1100 }}>
        <div className="inv-cols">
        <section className="inv-bloc">
          <h2>Inventaire</h2>
          <div className="inv-grille">
            <div className="field inv-large"><label htmlFor="ed-inv">Inventaire</label>
              <select id="ed-inv" name="id" required defaultValue="">
                <option value="" disabled>Choisir…</option>
                {rows.map((i) => <option key={i.id} value={i.id}>{ref("I", i.number)}{i.etablissement ? ` · ${i.etablissement}${i.depot ? `/${i.depot.replace(/,/g, "+")}` : ""}` : ""} · {i.dateInventaire ? i.dateInventaire.split("-").reverse().join("/") : ""} · {i.label} ({INV_STATUS[i.status]?.label ?? i.status})</option>)}
              </select>
            </div>
          </div>
        </section>
        <section className="inv-bloc">
          <h2>Édition</h2>
          <div className="inv-grille">
            <label className="chk inv-large"><input type="radio" name="etat" value="comptage" defaultChecked /><span>Feuille de comptage</span></label>
            <label className="chk inv-large"><input type="radio" name="etat" value="ecarts" /><span>État des écarts valorisés</span></label>
            <label className="chk inv-large"><input type="radio" name="etat" value="valorisation" /><span>Valorisation (avant / après, par famille)</span></label>
          </div>
          </section>
        <section className="inv-bloc">
          <h2>Bases de valorisation</h2>
          <fieldset className="inv-bases" style={{ border: 0, padding: 0, margin: 0 }}>
            <div className="inv-grille">
              {(["pr", "pa", "dernierPa", "dernierPr", "prmp", "dernierPrmp"] as const).map((m) => <label key={m} className="chk"><input type="checkbox" name="base" value={m} defaultChecked={m === "pr"} /><span>{METHODES_VALO[m]}</span></label>)}
            </div>
          </fieldset>
        </section>
        <CriteresInventaire rows={articles} dimOpts={conf.dimOpts} sp={sp} edition />
        </div>
        <div className="inv-pied"><button className="btn btn-primary" disabled={!rows.length}>Aperçu</button></div>
      </form>
    </>
  );
}
