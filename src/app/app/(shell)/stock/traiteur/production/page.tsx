import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { besoinsBruts } from "@/lib/fabrication";
import { ImprimerBouton } from "../../fabrication/bon/ImprimerBouton";
import { creerOrdresProduction } from "../actions";

const q = (n: number) => String(Math.round(n * 1000) / 1000).replace(".", ",");

/** Bon de production (ce qu'il faut fabriquer) et liste de courses (matières à acheter) d'un événement traiteur. */
export default async function Production({ searchParams }: { searchParams: Promise<{ id?: string; ordres?: string }> }) {
  const { tenant, ecrire } = await requireRight("gestion");
  if (!tenant.settings.modules.recettes) redirect("/app/stock");
  const { id = "", ordres } = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const e = await db.query.evenementsTraiteur.findFirst({ where: and(eq(schema.evenementsTraiteur.id, id), eq(schema.evenementsTraiteur.tenantId, tenant.id)) });
  if (!e) notFound();
  const lignes = await db.select({ l: schema.evenementLignes, nom: schema.products.name }).from(schema.evenementLignes).innerJoin(schema.products, eq(schema.products.id, schema.evenementLignes.productId)).where(eq(schema.evenementLignes.evenementId, e.id)).orderBy(asc(schema.evenementLignes.position));
  const fiches = new Set((await db.select({ p: schema.fichesTechniques.productId }).from(schema.fichesTechniques).where(eq(schema.fichesTechniques.tenantId, tenant.id))).map((x) => x.p));
  const courses = await besoinsBruts(tenant.id, lignes.map((x) => ({ productId: x.l.productId, qte: x.l.qte })));
  return (
    <div className="bon-fab">
      <div className="row"><h1>Production et courses · {e.number}</h1><span className="spacer" /><Link className="btn hors-fenetre" href={`/app/stock/traiteur/fiche?id=${e.id}`}>← Événement</Link><ImprimerBouton /></div>
      {ordres !== undefined && <p className="ok">✅ {ordres} ordre(s) de fabrication créé(s) (Stock &gt; Production).</p>}
      <p><b>{e.nom}</b> le {e.dateEvenement.split("-").reverse().join("/")}{e.convives ? `, ${e.convives} convives` : ""}.</p>
      <h3>Bon de production</h3>
      <table className="t">
        <thead><tr><th>Article</th><th>Quantité</th><th>Fabrication</th></tr></thead>
        <tbody>{lignes.map((x) => <tr key={x.l.id}><td>{x.nom}</td><td>{q(x.l.qte)}</td><td>{fiches.has(x.l.productId) ? "Recette" : "Acheté tel quel"}</td></tr>)}</tbody>
      </table>
      {ecrire && <form action={creerOrdresProduction} className="hors-fenetre"><input type="hidden" name="id" value={e.id} /><button className="btn btn-sm btn-primary">Créer les ordres de fabrication</button></form>}
      <h3>Liste de courses</h3>
      <table className="t">
        <thead><tr><th>Matière</th><th>Besoin</th><th>En stock</th><th>À acheter</th></tr></thead>
        <tbody>
          {courses.map((c) => <tr key={c.ingredientId}><td>{c.nom}</td><td>{q(c.qte)} {c.unite}</td><td>{c.stock === null ? "non suivi" : q(c.stock)}</td><td style={{ fontWeight: c.aAcheter > 0 ? 700 : 400 }}>{c.aAcheter > 0 ? `${q(c.aAcheter)} ${c.unite}` : "—"}</td></tr>)}
          {!courses.length && <tr><td colSpan={4} className="muted">Ajoute des lignes à l&apos;événement.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
