import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { emetteurDe } from "@/lib/documents";
import { LIBELLE_RELANCE } from "@/lib/abonnements";
import { ApercuBarre } from "@/components/ApercuBarre";
import { retourSur } from "@/lib/apercu";
import { refDoc } from "@/lib/negoce";

const fr = (d: string) => d.split("-").reverse().join("/");

/** Courrier de relance d'une facture (relance déjà enregistrée), à imprimer ou enregistrer en PDF. */
export default async function CourrierRelance({ searchParams }: { searchParams: Promise<{ rid?: string; retour?: string }> }) {
  const { tenant } = await requireRight("gestion");
  const { rid, retour } = await searchParams;
  const r = rid ? await db.query.relancesFactures.findFirst({ where: and(eq(schema.relancesFactures.id, rid), eq(schema.relancesFactures.tenantId, tenant.id)) }) : undefined;
  const d = r ? await db.query.salesDocs.findFirst({ where: and(eq(schema.salesDocs.id, r.docId), eq(schema.salesDocs.tenantId, tenant.id)) }) : undefined;
  if (!r || !d) return <main className="pa-page"><p>Relance introuvable.</p></main>;
  const client = d.customerId ? await db.query.customers.findFirst({ where: eq(schema.customers.id, d.customerId) }) : undefined;
  const pr = client?.profile ?? {};
  const adresse = [pr.address1, pr.address2, pr.address3, [pr.zip, pr.city].filter(Boolean).join(" "), pr.country].filter((x): x is string => typeof x === "string" && !!x);
  const { emetteur } = emetteurDe(tenant);
  return (
    <main className="dr-imprimer">
      <style>{`@page { size: A4; margin: 0; }`}</style>
      <div className="dr-barre no-print"><ApercuBarre cible=".dr-imprimer" fichier={`relance-${refDoc("facture", d.number)}-${r.niveau}`} retour={retourSur(retour)} /></div>
      <div className="dr-page dr-apercu" style={{ width: "210mm", padding: "20mm", fontSize: "11pt", color: "#111" }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: "20mm" }}>
          <div><b>{emetteur.nom}</b>{emetteur.adresse.map((l) => <div key={l}>{l}</div>)}{emetteur.telephone && <div>{emetteur.telephone}</div>}{emetteur.siret && <div>SIRET {emetteur.siret}</div>}</div>
          <div style={{ minWidth: "70mm" }}><b>{d.customerName}</b>{adresse.map((l) => <div key={l}>{l}</div>)}</div>
        </div>
        <div style={{ margin: "14mm 0 8mm", textAlign: "right" }}>Le {fr(r.date)}</div>
        <div style={{ marginBottom: "8mm" }}><b>Objet : {r.objet}</b><div className="muted" style={{ fontSize: "9pt" }}>{LIBELLE_RELANCE[r.niveau]}</div></div>
        <div style={{ whiteSpace: "pre-wrap", lineHeight: 1.5 }}>{r.corps}</div>
      </div>
    </main>
  );
}
