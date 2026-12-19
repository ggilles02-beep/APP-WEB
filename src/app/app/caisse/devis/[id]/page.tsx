import { dateFr } from "@/lib/dates";
import { and, eq, inArray, like, sql } from "drizzle-orm";
import { logEvent } from "@/lib/events";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { ligneHt, lettreRevision, refDevis, refDoc, totaux, type TypeDoc } from "@/lib/negoce";
import { emetteurDe, type DocData } from "@/lib/documents";
import { DocImpression } from "@/components/DocImpression";
import { poste_ } from "./poste";
import { reglage } from "@/lib/reglages-caisse";

const jj = (d?: string | null) => dateFr(d) || undefined;

/** Devis établi en caisse, mis en page A4 avec le modèle « Devis » (fiche caisse > Ticket de caisse > Devis). */
export default async function DevisCaisse({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ modele?: string; retour?: string }> }) {
  const { tenant, d: droits } = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  if (!droits.gerant && !droits.action("devisCaisse") && !droits.action("devisConsulter")) return <main className="pa-page"><p className="error">Tu n&apos;as pas le droit de consulter les devis.</p></main>;
  const dc = /^[0-9a-f-]{36}$/i.test(id) ? await db.query.salesDocs.findFirst({ where: and(eq(schema.salesDocs.id, id), eq(schema.salesDocs.tenantId, tenant.id), inArray(schema.salesDocs.type, ["devis", "facture"])) }) : undefined;
  if (!dc) return <main className="pa-page"><p>Devis introuvable.</p></main>;
  const client = dc.customerId ? await db.query.customers.findFirst({ where: eq(schema.customers.id, dc.customerId) }) : undefined;
  const pr = client?.profile ?? {};
  const adresse = [pr.address1, pr.address2, [pr.zip, pr.city].filter(Boolean).join(" "), pr.country].filter((x): x is string => typeof x === "string" && !!x);
  const t = totaux(dc.lines, dc.pied);
  const { emetteur, logoUrl } = emetteurDe(tenant);
  const data: DocData = {
    nature: dc.type as TypeDoc, numero: refDevis(dc), date: jj(dc.date) ?? "", echeance: jj(dc.dueDate),
    emetteur, destinataire: { nom: dc.customerName, code: client?.code ?? undefined, adresse },
    lignes: dc.lines.map((l) => { const ht = ligneHt(l); return { code: l.sku ?? "", designation: l.name, qte: l.qty, puCents: l.priceCents, remisePct: l.remisePct, tvaRate: l.vatRate, htCents: ht, ttcCents: Math.round(ht * (1 + l.vatRate / 10000)) }; }),
    totaux: { htCents: t.ht, tvaCents: t.tva, ttcCents: t.ttc, parTaux: t.parTaux.map(([taux, x]) => ({ taux, baseCents: x.base, tvaCents: x.tva })) },
    notes: dc.type === "devis" ? [...(dc.infos?.revision ? [`Révision ${lettreRevision(dc.infos.revision)}${dc.infos.versionDe ? ` — remplace le devis ${dc.infos.versionDe}` : " du devis"}.`] : []), ...(dc.infos?.remplacePar ? [`Ce devis est remplacé par ${dc.infos.remplacePar}.`] : [])] : [],
  };
  // Facture générée depuis un devis : réimpression = DUPLICATA journalisé (rang 2 et plus).
  if (dc.type === "facture") {
    const { user } = await requireUser();
    const marque = `Facture ${data.numero} · impression n° `;
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.events).where(and(eq(schema.events.tenantId, tenant.id), eq(schema.events.type, "facture"), like(schema.events.message, `${marque}%`)));
    await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "facture", message: `${marque}${n + 1}${n > 0 ? " (DUPLICATA)" : ""} · ${dc.customerName}` });
    if (n > 0) data.numero = `${data.numero} · DUPLICATA`;
  }
  const exemplaires = dc.type === "facture" ? Number(await poste_(tenant.settings, (p) => reglage<number>(p, "factExemplaires"))) || 1 : 1;
  const format = dc.type === "facture" ? await poste_(tenant.settings, (p) => reglage<string>(p, "factFormat")) : undefined;
  const mailto = client?.email ? `mailto:${encodeURIComponent(client.email)}?subject=${encodeURIComponent(`Votre ${dc.type === "facture" ? "facture" : "devis"} ${refDoc(dc.type as TypeDoc, dc.number)}`)}&body=${encodeURIComponent(`Bonjour,\n\nVeuillez trouver ${dc.type === "facture" ? "votre facture" : "votre devis"} ${refDoc(dc.type as TypeDoc, dc.number)} d'un montant de ${(t.ttc / 100).toFixed(2).replace(".", ",")} € TTC.\n\nCordialement,\n${tenant.name}`)}` : undefined;
  const modele = sp.modele ?? (await poste_(tenant.settings, (p) => reglage<string>(p, dc.type === "facture" ? "factModele" : "devModele"))) ?? undefined;
  return <DocImpression company={tenant.settings.company} nature={dc.type as "devis" | "facture"} data={data} logoUrl={logoUrl} modeleId={modele || undefined} gerant={droits.gerant} exemplaires={exemplaires} format={format} mailto={mailto} retour={sp.retour === "liste" ? "/app/ventes/devis" : "/app/caisse"} />;
}
