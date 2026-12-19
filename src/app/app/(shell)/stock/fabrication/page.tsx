import Link from "next/link";
import { redirect } from "next/navigation";
import { and, desc, eq, gte, lte, ne } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { todayParis } from "@/lib/encaissements";
import { creerOrdre, terminer, annuler } from "./actions";

const q = (n: number) => String(Math.round(n * 1000) / 1000).replace(".", ",");
const LIB: Record<string, string> = { lance: "En cours", termine: "Terminé", annule: "Annulé" };
const ERR: Record<string, string> = { champs: "Choisis un article et une quantité.", fiche: "Cet article n'a pas de fiche technique.", termine: "Quantités incorrectes ou ordre déjà terminé." };

/** Ordres de fabrication : produire un article depuis sa fiche technique ; la fin de l'ordre sort les ingrédients et fait entrer le produit fini. */
export default async function Fabrication({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant, ecrire } = await requireRight("gestion");
  if (!tenant.settings.modules.recettes) redirect("/app/stock");
  const sp = await searchParams;
  const auj = todayParis();
  const statut = sp.statut ?? "lance";
  const du = sp.du === undefined ? auj : sp.du, au = sp.au === undefined ? auj : sp.au;
  const O = schema.ordresFabrication;
  const conds = [eq(O.tenantId, tenant.id)];
  if (statut === "lance") conds.push(eq(O.statut, "lance"));
  else {
    if (statut === "termine") conds.push(eq(O.statut, "termine")); else conds.push(ne(O.statut, "annule"));
    if (du) conds.push(gte(O.datePrevue, du)); if (au) conds.push(lte(O.datePrevue, au));
  }
  const [ordres, fiches] = await Promise.all([
    db.select().from(O).where(and(...conds)).orderBy(desc(O.createdAt)).limit(300),
    db.select({ id: schema.products.id, name: schema.products.name, unite: schema.fichesTechniques.uniteRendement }).from(schema.fichesTechniques).innerJoin(schema.products, eq(schema.products.id, schema.fichesTechniques.productId)).where(eq(schema.fichesTechniques.tenantId, tenant.id)),
  ]);
  const noms = new Map((await db.select({ id: schema.products.id, name: schema.products.name }).from(schema.products).where(eq(schema.products.tenantId, tenant.id))).map((p) => [p.id, p.name]));
  return (
    <>
      <h1>Ordres de fabrication</h1>
      {sp.ok && <p className="ok">✅ {sp.ok === "cree" ? "Ordre créé." : sp.ok === "termine" ? "Ordre terminé : stock mis à jour." : "Ordre annulé."}</p>}
      {sp.err && <p className="error">{ERR[sp.err] ?? "Erreur."}</p>}
      {ecrire && (
        <form action={creerOrdre} className="card fab-form">
          <select name="productId" required aria-label="Article à fabriquer"><option value="">— Article à fabriquer —</option>{fiches.map((f) => <option key={f.id} value={f.id}>{f.name} ({f.unite})</option>)}</select>
          <input name="quantite" inputMode="decimal" placeholder="Quantité" aria-label="Quantité" className="court" required />
          <input type="date" name="datePrevue" defaultValue={auj} aria-label="Date prévue" />
          <input name="note" placeholder="Note" maxLength={200} aria-label="Note" />
          <button className="btn btn-primary">Créer l&apos;ordre</button>
        </form>
      )}
      <form data-filtres className="card row filtres" method="get">
        <select name="statut" defaultValue={statut} aria-label="Statut"><option value="lance">En cours</option><option value="termine">Terminés</option><option value="tous">Tous</option></select>
        {statut !== "lance" && <><input type="date" name="du" defaultValue={du} aria-label="Du" /><input type="date" name="au" defaultValue={au} aria-label="Au" /></>}
        <button className="btn btn-sm">Afficher</button>
      </form>
      <div className="card" style={{ padding: 0 }}>
        <table className="t">
          <thead><tr><th>N°</th><th>Date</th><th>Article</th><th>Quantité</th><th>Statut</th><th>Produit / pertes</th><th></th></tr></thead>
          <tbody>
            {ordres.map((o) => (
              <tr key={o.id}>
                <td>{o.number}</td><td>{o.datePrevue.split("-").reverse().join("/")}</td><td>{noms.get(o.productId) ?? "?"}</td><td>{q(o.quantite)}</td><td>{LIB[o.statut]}</td>
                <td>{o.statut === "termine" ? `${q(o.quantiteProduite ?? 0)} / ${q(o.pertes)}` : ""}</td>
                <td className="fab-act">
                  <Link className="btn btn-sm" href={`/app/stock/fabrication/bon?id=${o.id}`}>Bon</Link>
                  {ecrire && o.statut === "lance" && (
                    <>
                      <form action={terminer} className="fab-fin"><input type="hidden" name="id" value={o.id} /><input name="produite" inputMode="decimal" defaultValue={q(o.quantite)} className="court" aria-label="Produit" /><input name="pertes" inputMode="decimal" placeholder="Pertes" className="court" aria-label="Pertes" /><button className="btn btn-sm btn-primary">Terminer</button></form>
                      <form action={annuler}><input type="hidden" name="id" value={o.id} /><button className="btn btn-sm">Annuler</button></form>
                    </>
                  )}
                </td>
              </tr>
            ))}
            {!ordres.length && <tr><td colSpan={7} className="muted">Aucun ordre.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
