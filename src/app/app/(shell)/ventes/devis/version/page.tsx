import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { euros } from "@/lib/money";
import { lettreRevision, refDevis } from "@/lib/negoce";
import { nouvelleVersionDevis } from "../../../negoce/actions";

/** Confirmation avant de créer la version suivante d'un devis. */
export default async function NouvelleVersion({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { tenant, d } = await requireUser();
  const { id } = await searchParams;
  if (!d.gerant && !d.action("devisConsulter")) return <p className="error">Tu n&apos;as pas le droit de créer une nouvelle version.</p>;
  const dv = id && /^[0-9a-f-]{36}$/i.test(id) ? await db.query.salesDocs.findFirst({ where: and(eq(schema.salesDocs.id, id), eq(schema.salesDocs.tenantId, tenant.id), eq(schema.salesDocs.type, "devis")) }) : undefined;
  if (!dv) return <p>Devis introuvable.</p>;
  const rev = (dv.infos?.revision ?? 0) + 1;
  return (
    <>
      <h1>NOUVELLE VERSION DU DEVIS</h1>
      <div className="card" style={{ maxWidth: 560 }}>
        <p><b>{refDevis(dv)}</b> · {dv.customerName} · <b>{euros(dv.totalTtcCents)}</b> TTC</p>
        <p>Une copie est créée en révision <b>{lettreRevision(rev)}</b> avec un nouveau numéro, modifiable. L&apos;ancien devis est marqué « Remplacé » et ne se modifie plus.</p>
        <form action={nouvelleVersionDevis} className="row">
          <input type="hidden" name="id" value={dv.id} />
          <button className="btn btn-primary">Créer la nouvelle version</button>
          <Link className="btn" href="/app/ventes/devis">Retour</Link>
        </form>
      </div>
    </>
  );
}
