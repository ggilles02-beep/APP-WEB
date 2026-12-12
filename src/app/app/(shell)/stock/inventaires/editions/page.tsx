import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { INV_STATUS, ref } from "@/lib/achats";
import { editerInventaire } from "../../achats-actions";
import { METHODES_VALO } from "@/lib/valorisation";

/** Éditions des inventaires (GYL 12 déc.) : feuille de comptage, état des écarts, valorisation. */
export default async function EditionsInventaires({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const { tenant } = await requireRight("gestion");
  const sp = await searchParams;
  const rows = await db.query.inventories.findMany({ where: eq(schema.inventories.tenantId, tenant.id), orderBy: desc(schema.inventories.number), limit: 200 });
  return (
    <>
      <h1>Éditions des inventaires</h1>
      {sp.err === "choix" && <p className="error">Choisis un inventaire et une édition.</p>}
      <form action={editerInventaire} className="card inv-fen" style={{ maxWidth: 640 }}>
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
            <label className="chk inv-large"><input type="radio" name="etat" value="comptage" defaultChecked /><span>Feuille de comptage (articles, stock théorique, case à remplir)</span></label>
            <label className="chk inv-large"><input type="radio" name="etat" value="ecarts" /><span>État des écarts valorisés (théorique, compté, écart, prix, valeur ; totaux positif, négatif, net)</span></label>
            <label className="chk inv-large"><input type="radio" name="etat" value="valorisation" /><span>Valorisation de l&apos;inventaire (avant / après, par famille)</span></label>
          </div>
          <div className="field" style={{ marginTop: ".4rem", maxWidth: "26rem" }}>
            <label htmlFor="ed-base">Base de valorisation (écarts et valorisation)</label>
            <select id="ed-base" name="base" defaultValue="pr">
              {(["pr", "pa", "dernierPa", "dernierPr", "prmp", "dernierPrmp"] as const).map((m) => <option key={m} value={m}>{METHODES_VALO[m]}</option>)}
            </select>
          </div>
        </section>
        <div className="inv-pied"><button className="btn btn-primary" disabled={!rows.length}>Aperçu</button></div>
      </form>
    </>
  );
}
