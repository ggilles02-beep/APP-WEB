import { FUSEAU } from "@/lib/fuseau";
import { dateFr } from "@/lib/dates";
import { texteInfos } from "@/lib/infos";
import { etablissementsFor } from "@/lib/societe";
import { euros } from "@/lib/money";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { MODES_REGLEMENT, lettreRevision, ligneHt, refDevis, refDoc, totaux, type TypeDoc } from "@/lib/negoce";
import { emetteurDe, type DocData } from "@/lib/documents";
import { DocImpression } from "@/components/DocImpression";
import { retourSur } from "@/lib/apercu";
import { conditionsGarantie, libelleGarantie } from "@/lib/garanties";
import { inArray } from "drizzle-orm";

const jj = (d?: string | null) => dateFr(d) || undefined;
const jour = (d: Date) => d.toLocaleDateString("fr-FR", { timeZone: FUSEAU });

/** Pièce de vente négoce mise en page avec le modèle de document de sa nature (Paramètres › Documents). */
export default async function ImprimerNegoce({ searchParams }: { searchParams: Promise<{ id?: string; modele?: string; retour?: string }> }) {
  const { tenant, d: droits } = await requireRight("gestion");
  const { id, modele, retour } = await searchParams;
  const d = id ? await db.query.salesDocs.findFirst({ where: and(eq(schema.salesDocs.id, id), eq(schema.salesDocs.tenantId, tenant.id)) }) : undefined;
  if (!d) return <main className="pa-page"><p>Pièce introuvable.</p></main>;
  const client = d.customerId ? await db.query.customers.findFirst({ where: eq(schema.customers.id, d.customerId) }) : undefined;
  const pr = client?.profile ?? {};
  const adresse = [pr.address1, pr.address2, pr.address3, [pr.zip, pr.city].filter(Boolean).join(" "), pr.country].filter((x): x is string => typeof x === "string" && !!x);
  const t = totaux(d.lines, d.pied);
  const { emetteur, logoUrl } = emetteurDe(tenant);
  const notes: string[] = [];
  if ((d.type === "facture" || d.type === "acompte") && d.paidAt) notes.push(`Réglée le ${jour(d.paidAt)} (${MODES_REGLEMENT[d.paymentMethod ?? ""] ?? ""}).`);
  if ((d.type === "avoir" || d.type === "avoir_stock") && d.paidAt) notes.push(`Remboursé le ${jour(d.paidAt)}.`);
  if (t.remise) notes.push(`Remise globale ${(d.pied.remisePct ?? 0).toLocaleString("fr-FR")} % : −${euros(t.remise)} HT (déduite des totaux).`);
  if (t.port) notes.push(`Port : ${euros(t.port)} HT (inclus dans les totaux).`);
  for (const [k, l] of [["frais", "Frais"], ["taxes", "Taxes"], ["eco", "Éco-participation"]] as const) if (t.frais[k]) notes.push(`${l} : ${euros(t.frais[k])} (inclus dans les totaux).`);
  if (t.acompte) notes.push(`Acompte versé : ${euros(t.acompte)} · Net à payer : ${euros(t.net)}.`);
  const ti = texteInfos(d.infos, (c) => etablissementsFor(tenant.settings).etablissements.find((e) => e.code === c)?.name);
  if (ti) notes.unshift(ti);
  if (d.type === "devis" && d.infos?.revision) notes.push(`Révision ${lettreRevision(d.infos.revision)}${d.infos.versionDe ? ` — remplace le devis ${d.infos.versionDe}` : " du devis"}.`);
  if (d.type === "devis" && d.infos?.remplacePar) notes.push(`Ce devis est remplacé par ${d.infos.remplacePar}.`);
  if (d.note) notes.push(`Remarque : ${d.note}`);
  // Conditions de garantie en pied des bons de livraison et factures dont une ligne est garantie.
  let mentions: string[] = [];
  if (d.type === "livraison" || d.type === "facture") {
    const ids = [...new Set(d.lines.filter((l) => l.garantieMois).map((l) => l.productId).filter(Boolean))];
    const prods = ids.length ? await db.select({ id: schema.products.id, profile: schema.products.profile }).from(schema.products).where(and(eq(schema.products.tenantId, tenant.id), inArray(schema.products.id, ids))) : [];
    mentions = conditionsGarantie(tenant.settings, d.lines, new Map(prods.map((p) => [p.id, (p.profile ?? {}) as Record<string, unknown>])));
  }
  const data: DocData = {
    nature: d.type as TypeDoc,
    numero: refDevis(d),
    date: jj(d.date) ?? "",
    echeance: jj(d.dueDate),
    reference: d.customerRef || undefined,
    emetteur,
    destinataire: { nom: d.customerName, code: client?.code ?? undefined, adresse },
    lignes: d.lines.map((l) => {
      const ht = ligneHt(l);
      const gar = d.type === "livraison" || d.type === "facture" ? libelleGarantie(l) : "";
      return { code: l.sku ?? "", designation: gar ? `${l.name} — ${gar}` : l.name, qte: l.qty, puCents: l.priceCents, remisePct: l.remisePct, tvaRate: l.vatRate, htCents: ht, ttcCents: Math.round(ht * (1 + l.vatRate / 10000)) };
    }),
    totaux: { htCents: t.ht, tvaCents: t.tva, ttcCents: t.ttc, parTaux: t.parTaux.map(([taux, x]) => ({ taux, baseCents: x.base, tvaCents: x.tva })) },
    notes,
    mentions: mentions.length ? mentions : undefined,
  };
  return <DocImpression company={tenant.settings.company} nature={d.type as TypeDoc} data={data} logoUrl={logoUrl} modeleId={modele} gerant={droits.gerant} retour={retourSur(retour)} />;
}
