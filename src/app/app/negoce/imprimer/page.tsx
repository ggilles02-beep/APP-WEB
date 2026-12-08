import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { MODES_REGLEMENT, TYPES, ligneHt, refDoc, totaux, type TypeDoc } from "@/lib/negoce";
import { shopLines } from "@/lib/ticket";
import PrintButton from "../../ticket/[id]/PrintButton";

const jj = (d?: string | null) => (d ? d.split("-").reverse().join("/") : "");

/** Pièce de vente négoce prête à imprimer (devis, commande, bon de livraison, facture). */
export default async function ImprimerNegoce({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { tenant } = await requireRight("gestion");
  const { id } = await searchParams;
  const d = id ? await db.query.salesDocs.findFirst({ where: and(eq(schema.salesDocs.id, id), eq(schema.salesDocs.tenantId, tenant.id)) }) : undefined;
  if (!d) return <main className="pa-page"><p>Pièce introuvable.</p></main>;
  const client = d.customerId ? await db.query.customers.findFirst({ where: eq(schema.customers.id, d.customerId) }) : undefined;
  const pr = client?.profile ?? {};
  const adresse = [pr.address1, pr.address2, pr.address3, [pr.zip, pr.city].filter(Boolean).join(" "), pr.country].filter(Boolean);
  const t = totaux(d.lines);
  const bl = d.type === "livraison" || d.type === "preparation" || d.type === "retour";
  return (
    <main className="pa-page">
      <header className="pa-head">
        <div><b>{tenant.name}</b>{shopLines(tenant.settings).map((l, i) => <div key={i}>{l}</div>)}</div>
        <div className="no-print"><PrintButton auto /></div>
      </header>
      <div className="pa-dest">
        <div>
          <h1>{TYPES[d.type as TypeDoc]?.label} {refDoc(d.type, d.number)}</h1>
          <div>Date : {jj(d.date)}</div>
          {d.dueDate && <div>{d.type === "facture" || d.type === "acompte" ? "Échéance" : d.type === "devis" || d.type === "proforma" ? "Valable jusqu'au" : "Pour le"} : {jj(d.dueDate)}</div>}
          {d.customerRef && <div>Votre référence : {d.customerRef}</div>}
        </div>
        <div className="pa-client"><b>{d.customerName}</b>{client?.code && <div>Code client {client.code}</div>}{adresse.map((l, i) => <div key={i}>{l}</div>)}</div>
      </div>
      <table className="pa-table">
        <thead><tr><th>Code</th><th>Désignation</th><th className="num">Quantité</th>{!bl && <><th className="num">PU HT</th><th className="num">Remise</th><th className="num">TVA</th><th className="num">Montant HT</th></>}</tr></thead>
        <tbody>
          {d.lines.map((l, i) => (
            <tr key={i}>
              <td>{l.sku ?? ""}</td><td>{l.name}</td><td className="num">{l.qty.toLocaleString("fr-FR")}</td>
              {!bl && <><td className="num">{euros(l.priceCents)}</td><td className="num">{l.remisePct ? `${l.remisePct.toLocaleString("fr-FR")} %` : ""}</td><td className="num">{(l.vatRate / 100).toLocaleString("fr-FR")} %</td><td className="num">{euros(ligneHt(l))}</td></>}
            </tr>
          ))}
        </tbody>
      </table>
      {!bl && (
        <div className="pa-totaux">
          <table className="pa-table">
            <thead><tr><th>Taux TVA</th><th className="num">Base HT</th><th className="num">TVA</th></tr></thead>
            <tbody>{t.parTaux.map(([r, x]) => <tr key={r}><td>{(r / 100).toLocaleString("fr-FR")} %</td><td className="num">{euros(x.base)}</td><td className="num">{euros(x.tva)}</td></tr>)}</tbody>
          </table>
          <table className="pa-table">
            <tbody>
              <tr><td>Total HT</td><td className="num">{euros(t.ht)}</td></tr>
              <tr><td>TVA</td><td className="num">{euros(t.tva)}</td></tr>
              <tr><th>Total TTC</th><th className="num">{euros(t.ttc)}</th></tr>
            </tbody>
          </table>
        </div>
      )}
      {d.type === "livraison" && <p style={{ marginTop: "2rem" }}>Marchandise reçue en bon état — date, nom et signature du client :</p>}
      {d.type === "preparation" && <p style={{ marginTop: "2rem" }}>Préparé par : ______________ le ____/____/______ · Contrôlé par : ______________</p>}
      {d.type === "proforma" && <p className="pa-mentions">Facture proforma : document sans valeur comptable, établi avant la facture définitive.</p>}
      {d.type === "avoir" && <p className="pa-mentions">Avoir à déduire de vos prochains règlements ou remboursé{d.paidAt ? ` le ${d.paidAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}` : ""}.</p>}
      {d.note && <p><small>Remarque</small>{d.note}</p>}
      {(d.type === "facture" || d.type === "acompte") && (
        <p className="pa-mentions">
          {d.paidAt ? `Facture réglée le ${d.paidAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })} (${MODES_REGLEMENT[d.paymentMethod ?? ""] ?? ""}).` : `À régler au plus tard le ${jj(d.dueDate)}.`}{" "}
          En cas de retard de paiement : pénalités au taux légal en vigueur et indemnité forfaitaire de 40 € pour frais de recouvrement. Pas d&apos;escompte pour paiement anticipé.
        </p>
      )}
    </main>
  );
}
