import { notFound, redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { besoinsDe } from "@/lib/fabrication";
import { ImprimerBouton } from "./ImprimerBouton";

const q = (n: number) => String(Math.round(n * 1000) / 1000).replace(".", ",");

/** Bon de fabrication : ce qu'il faut sortir pour produire l'ordre (à imprimer pour la cuisine ou le laboratoire). */
export default async function Bon({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { tenant } = await requireRight("gestion");
  if (!tenant.settings.modules.recettes) redirect("/app/stock");
  const { id = "" } = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const o = await db.query.ordresFabrication.findFirst({ where: and(eq(schema.ordresFabrication.id, id), eq(schema.ordresFabrication.tenantId, tenant.id)) });
  if (!o) notFound();
  const p = await db.query.products.findFirst({ where: eq(schema.products.id, o.productId) });
  const besoins = await besoinsDe(tenant.id, o.productId, o.quantite);
  return (
    <div className="bon-fab">
      <div className="row"><h1>Bon de fabrication {o.number}</h1><span className="spacer" /><ImprimerBouton /></div>
      <p><b>{p?.name}</b> : {q(o.quantite)} à produire pour le {o.datePrevue.split("-").reverse().join("/")}.{o.note ? ` ${o.note}` : ""}</p>
      <table className="t">
        <thead><tr><th>Ingrédient</th><th>Quantité à sortir</th><th>En stock</th></tr></thead>
        <tbody>{besoins.map((b) => <tr key={b.ingredientId}><td>{b.nom}</td><td>{q(b.qte)} {b.unite}</td><td style={{ color: b.stock !== null && b.stock < b.qte ? "#dc2626" : undefined }}>{b.stock === null ? "non suivi" : q(b.stock)}</td></tr>)}</tbody>
      </table>
    </div>
  );
}
