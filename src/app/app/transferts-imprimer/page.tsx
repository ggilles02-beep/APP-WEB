import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { emetteurDe, type DocData } from "@/lib/documents";
import { DocImpression } from "@/components/DocImpression";
import { depotsInfo, refTr } from "@/lib/transferts";
import { etablissementsFor } from "@/lib/societe";

const jour = (d: Date) => d.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" });

/** Bon de transfert ou facture de transfert, avec le modèle de document choisi. */
export default async function ImprimerTransfert({ searchParams }: { searchParams: Promise<{ id?: string; doc?: string; modele?: string }> }) {
  const { tenant, d } = await requireRight("gestion");
  const sp = await searchParams;
  const t = sp.id ? await db.query.transferts.findFirst({ where: and(eq(schema.transferts.id, sp.id), eq(schema.transferts.tenantId, tenant.id)) }) : undefined;
  if (!t) return <main style={{ padding: "2rem" }}>Transfert introuvable.</main>;
  const facture = sp.doc === "facture" && t.factureNumber;
  const depots = depotsInfo(tenant.settings);
  const { etablissements } = etablissementsFor(tenant.settings);
  const arr = depots.find((x) => x.code === t.depotTo);
  const dep = depots.find((x) => x.code === t.depotFrom);
  const e = etablissements.find((x) => x.code === arr?.etablissement);
  const { emetteur, logoUrl } = emetteurDe(tenant);
  const recu = t.status === "recu" || t.status === "ecart";
  const lignes = t.lines.map((l) => {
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
    reference: facture ? `Transfert ${refTr(t.number)}` : undefined,
    emetteur,
    destinataire: { titre: "Destinataire", nom: `${e?.name ?? arr?.etabName ?? t.depotTo} · dépôt ${arr?.name ?? t.depotTo}`, code: arr?.etablissement, adresse: [e?.address ?? "", [e?.zip, e?.city].filter(Boolean).join(" ")].filter(Boolean) },
    lignes,
    totaux: { htCents: ht, tvaCents: tva, ttcCents: ht + tva, parTaux: facture ? parTaux : [] },
    notes: [`Départ : ${dep?.name ?? t.depotFrom} (${dep?.etabName ?? ""}) · Arrivée : ${arr?.name ?? t.depotTo} (${arr?.etabName ?? ""})`, ...(t.note ? [t.note] : [])],
  };
  return <DocImpression company={tenant.settings.company} nature={data.nature} data={data} logoUrl={logoUrl} modeleId={sp.modele} gerant={d.gerant} />;
}
