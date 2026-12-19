import { FUSEAU } from "@/lib/fuseau";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { emetteurDe, type DocData } from "@/lib/documents";
import { DocImpression } from "@/components/DocImpression";
import { depotsInfo, refTr } from "@/lib/transferts";
import { etablissementsFor } from "@/lib/societe";

const jour = (d: Date) => d.toLocaleDateString("fr-FR", { timeZone: FUSEAU });

/** Bon de transfert ou facture de transfert, avec le modèle de document choisi. */
export default async function ImprimerTransfert({ searchParams }: { searchParams: Promise<{ id?: string; ft?: string; doc?: string; modele?: string }> }) {
  const { tenant, d } = await requireRight("gestion");
  const sp = await searchParams;
  // ?ft=N : facture de transfert groupée (tous les transferts portant ce numéro de facture).
  const groupe = sp.ft && Number(sp.ft) > 0 ? await db.query.transferts.findMany({ where: and(eq(schema.transferts.tenantId, tenant.id), eq(schema.transferts.factureNumber, Number(sp.ft))), orderBy: (x, { asc }) => [asc(x.number)] }) : [];
  const t = groupe[0] ?? (sp.id ? await db.query.transferts.findFirst({ where: and(eq(schema.transferts.id, sp.id), eq(schema.transferts.tenantId, tenant.id)) }) : undefined);
  if (!t) return <main style={{ padding: "2rem" }}>Transfert introuvable.</main>;
  const tous = groupe.length ? groupe : [t];
  const facture = (sp.doc === "facture" || groupe.length > 0) && t.factureNumber;
  const depots = depotsInfo(tenant.settings);
  const { etablissements } = etablissementsFor(tenant.settings);
  const arr = depots.find((x) => x.code === t.depotTo);
  const dep = depots.find((x) => x.code === t.depotFrom);
  const e = etablissements.find((x) => x.code === arr?.etablissement);
  const { emetteur, logoUrl } = emetteurDe(tenant);
  const lignes = tous.flatMap((tr) => tr.lines.map((l) => ({ l, recu: tr.status === "recu" || tr.status === "ecart" }))).map(({ l, recu }) => {
    const q = recu ? l.recu ?? l.qty : l.qty;
    const ht = Math.round(q * (l.prixCents ?? 0));
    const taux = facture ? l.vatRate ?? 0 : 0;
    return { code: l.sku ?? "", designation: l.name + (l.dimension ? ` (${l.dimension})` : ""), qte: q, puCents: l.prixCents ?? 0, tvaRate: taux, htCents: ht, ttcCents: Math.round(ht * (1 + taux / 10000)) };
  });
  const par = new Map<number, number>();
  for (const x of lignes) par.set(x.tvaRate, (par.get(x.tvaRate) ?? 0) + x.htCents);
  const parTaux = [...par.entries()].map(([taux, base]) => ({ taux, baseCents: base, tvaCents: Math.round((base * taux) / 10000) }));
  const ht = parTaux.reduce((a, x) => a + x.baseCents, 0), tva = facture ? parTaux.reduce((a, x) => a + x.tvaCents, 0) : 0;
  const data: DocData = {
    nature: facture ? "transfert_facture" : "transfert",
    numero: facture ? "FT" + String(t.factureNumber).padStart(5, "0") : refTr(t.number),
    date: jour(facture && t.factureLe ? t.factureLe : t.createdAt),
    reference: facture ? `Transfert${tous.length > 1 ? "s" : ""} ${tous.map((x) => refTr(x.number)).join(", ")}` : undefined,
    emetteur,
    destinataire: { titre: "Destinataire", nom: `${e?.name ?? arr?.etabName ?? t.depotTo} · dépôt ${arr?.name ?? t.depotTo}`, code: arr?.etablissement, adresse: [e?.address ?? "", [e?.zip, e?.city].filter(Boolean).join(" ")].filter(Boolean) },
    lignes,
    totaux: { htCents: ht, tvaCents: tva, ttcCents: ht + tva, parTaux: facture ? parTaux : [] },
    notes: [`Départ : ${dep?.name ?? t.depotFrom} (${dep?.etabName ?? ""}) · Arrivée : ${arr?.name ?? t.depotTo} (${arr?.etabName ?? ""})`, ...tous.flatMap((x) => (x.note ? [x.note] : []))],
  };
  return <DocImpression company={tenant.settings.company} nature={data.nature} data={data} logoUrl={logoUrl} modeleId={sp.modele} gerant={d.gerant} />;
}
