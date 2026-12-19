import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { euros } from "@/lib/money";
import { refDoc } from "@/lib/negoce";
import { facturerDevis } from "../../../negoce/actions";

/** Confirmation avant de générer la facture d'un devis. */
export default async function FacturerDevis({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { tenant, d } = await requireUser();
  const { id } = await searchParams;
  if (!d.gerant && !d.action("devisFacturer")) return <p className="error">Tu n&apos;as pas le droit de générer une facture.</p>;
  const dv = id && /^[0-9a-f-]{36}$/i.test(id) ? await db.query.salesDocs.findFirst({ where: and(eq(schema.salesDocs.id, id), eq(schema.salesDocs.tenantId, tenant.id), eq(schema.salesDocs.type, "devis")) }) : undefined;
  if (!dv) return <p>Devis introuvable.</p>;
  return (
    <>
      <h1>GÉNÉRER LA FACTURE</h1>
      <div className="card" style={{ maxWidth: 560 }}>
        <p><b>{refDoc("devis", dv.number)}</b> · {dv.customerName} · {dv.lines.length} ligne{dv.lines.length > 1 ? "s" : ""} · <b>{euros(dv.totalTtcCents)}</b> TTC</p>
        <p>La facture reprend le client et les lignes du devis. Le stock sort à la facture et le devis ne pourra plus être transformé en ticket.</p>
        <form action={facturerDevis} className="row">
          <input type="hidden" name="id" value={dv.id} />
          <button className="btn btn-primary">Générer la facture</button>
          <Link className="btn" href="/app/ventes/devis">Retour</Link>
        </form>
      </div>
    </>
  );
}
