import { notFound, redirect } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { ImprimerBouton } from "../../fabrication/bon/ImprimerBouton";

const eur = (c: number) => (c / 100).toFixed(2).replace(".", ",") + " €";
const q = (n: number) => String(Math.round(n * 1000) / 1000).replace(".", ",");

/** Devis d'un événement traiteur, à imprimer ou à enregistrer en PDF. */
export default async function Devis({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { tenant } = await requireRight("gestion");
  if (!tenant.settings.modules.recettes) redirect("/app/stock");
  const { id = "" } = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const e = await db.query.evenementsTraiteur.findFirst({ where: and(eq(schema.evenementsTraiteur.id, id), eq(schema.evenementsTraiteur.tenantId, tenant.id)) });
  if (!e) notFound();
  const lignes = await db.select({ l: schema.evenementLignes, nom: schema.products.name, tva: schema.products.vatRate }).from(schema.evenementLignes).innerJoin(schema.products, eq(schema.products.id, schema.evenementLignes.productId)).where(eq(schema.evenementLignes.evenementId, e.id)).orderBy(asc(schema.evenementLignes.position));
  const client = e.clientId ? await db.query.customers.findFirst({ where: eq(schema.customers.id, e.clientId) }) : null;
  const total = lignes.reduce((n, x) => n + Math.round(x.l.qte * x.l.prixCents), 0);
  const tvaPar = new Map<number, number>();
  for (const x of lignes) { const t = Math.round(x.l.qte * x.l.prixCents); tvaPar.set(x.tva, (tvaPar.get(x.tva) ?? 0) + t - Math.round(t / (1 + x.tva / 10000))); }
  return (
    <div className="bon-fab">
      <div className="row"><h1>Devis {e.number}</h1><span className="spacer" /><ImprimerBouton /></div>
      <p><b>{tenant.name}</b></p>
      <p>Événement : <b>{e.nom}</b> le {e.dateEvenement.split("-").reverse().join("/")}{e.convives ? `, ${e.convives} convives` : ""}.{client ? ` Client : ${client.name}.` : ""}</p>
      <table className="t">
        <thead><tr><th>Désignation</th><th>Quantité</th><th>Prix TTC</th><th>Total TTC</th></tr></thead>
        <tbody>
          {lignes.map((x) => <tr key={x.l.id}><td>{x.nom}</td><td>{q(x.l.qte)}</td><td>{eur(x.l.prixCents)}</td><td>{eur(Math.round(x.l.qte * x.l.prixCents))}</td></tr>)}
          {[...tvaPar.entries()].map(([t, m]) => <tr key={t}><td colSpan={3} className="muted">dont TVA {String(t / 100).replace(".", ",")} %</td><td className="muted">{eur(m)}</td></tr>)}
          <tr><td colSpan={3}><b>Total TTC</b></td><td><b>{eur(total)}</b></td></tr>
        </tbody>
      </table>
      {e.note && <p>{e.note}</p>}
    </div>
  );
}
