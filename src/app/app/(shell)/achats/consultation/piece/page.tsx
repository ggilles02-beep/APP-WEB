import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { ORDER_STATUS, productsForLines, ref } from "@/lib/achats";
import { refAl } from "@/lib/annonces";
import { refPieceFf, TYPES_FF, STATUTS_FF, libelleStatutFf } from "@/lib/factures-fournisseurs";
import { dimOptions } from "@/lib/dimfiltre";
import { taxesNature } from "@/lib/taxes-pieces";
import { LinesEditor } from "@/components/LinesEditor";
import { CrumbExtra } from "@/components/CrumbExtra";
import type { NatureDoc } from "@/lib/documents";

const STATUTS_AN: Record<string, string> = { annoncee: "Annoncée", partielle: "Reçue en partie", recue: "Reçue", annulee: "Annulée" };
const fr = (d?: string | null) => (d ? d.split("-").reverse().join("/") : "");

/**
 * Achat › Consultation : une pièce s'ouvre dans sa grille de saisie, en lecture seule (GYL 11 déc.) :
 * en-tête, toutes les lignes, pied avec totaux ; seulement Imprimer et Fermer (retour à la liste).
 */
export default async function PieceEnLecture({ searchParams }: { searchParams: Promise<{ type?: string; id?: string; retour?: string }> }) {
  const { tenant } = await requireRight("gestion");
  const sp = await searchParams;
  const id = sp.id && /^[0-9a-f-]{36}$/.test(sp.id) ? sp.id : "";
  if (!id) notFound();
  const retour = sp.retour && sp.retour.startsWith("/app/achats/") ? sp.retour : "/app/achats/consultation";
  const T = tenant.id;
  type Ligne = { productId: string; qty: number; costCents: number | null; info?: string; ecoCents?: number | null };
  let titre = "", numero = "", statut = "", fournisseur = "", date = "", reference = "", refLabel = "Référence fournisseur", prevue = "", note = "", doc = "", nature: NatureDoc = "achat_commande", qtyLabel = "Quantité", infoLabel: string | undefined;
  let lignes: Ligne[] = [], pied: unknown, infos: { etablissement?: string; commercial?: string; refInterne?: string; devise?: string } = {};
  const jour = (d: Date) => d.toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" });
  if (sp.type === "commande") {
    const o = await db.query.purchaseOrders.findFirst({ where: and(eq(schema.purchaseOrders.id, id), eq(schema.purchaseOrders.tenantId, T)) });
    if (!o) notFound();
    titre = "Commande fournisseur"; numero = ref("C", o.number); statut = ORDER_STATUS[o.status]?.label ?? o.status; fournisseur = o.supplier; date = jour(o.createdAt); prevue = o.expectedDate ?? ""; note = o.note ?? "";
    doc = "commande"; nature = "achat_commande"; qtyLabel = "Commandé"; pied = o.pied; infos = o.infos ?? {};
    lignes = o.lines.map((l) => ({ productId: l.productId, qty: l.qty, costCents: l.unitCostCents, ecoCents: l.ecoCents, info: l.received ? `${l.received}` : "" }));
    if (o.lines.some((l) => l.received)) infoLabel = "Déjà reçu";
  } else if (sp.type === "annonce") {
    const a = await db.query.annonces.findFirst({ where: and(eq(schema.annonces.id, id), eq(schema.annonces.tenantId, T)) });
    if (!a) notFound();
    titre = "Annonce de livraison"; numero = refAl(a.number); statut = STATUTS_AN[a.status] ?? a.status; fournisseur = a.supplier; date = jour(a.createdAt); prevue = a.expectedDate ?? ""; reference = a.reference ?? ""; refLabel = "N° d'expédition"; note = a.note ?? "";
    doc = "annonce"; nature = "annonce"; qtyLabel = "Annoncé"; pied = a.pied; infos = a.infos ?? {};
    lignes = a.lines.map((l) => ({ productId: l.productId, qty: l.qty, costCents: l.unitCostCents, ecoCents: l.ecoCents, info: l.recu ? `${l.recu}` : "" }));
    if (a.lines.some((l) => l.recu)) infoLabel = "Déjà reçu";
  } else if (sp.type === "reception") {
    const r = await db.query.receptions.findFirst({ where: and(eq(schema.receptions.id, id), eq(schema.receptions.tenantId, T)) });
    if (!r) notFound();
    titre = "Réception"; numero = ref("R", r.number); statut = "Entrée en stock"; fournisseur = r.supplier; date = jour(r.createdAt); reference = r.deliveryNote ?? ""; refLabel = "N° de bon de livraison";
    doc = "reception"; nature = "reception"; qtyLabel = "Reçu"; pied = r.pied; infos = r.infos ?? {};
    lignes = r.lines.map((l) => ({ productId: l.productId, qty: l.qty, costCents: l.unitCostCents ?? null, ecoCents: l.ecoCents }));
  } else {
    const f = await db.query.facturesFournisseurs.findFirst({ where: and(eq(schema.facturesFournisseurs.id, id), eq(schema.facturesFournisseurs.tenantId, T)) });
    if (!f) notFound();
    titre = TYPES_FF[f.type as "facture"]?.label ?? "Facture fournisseur"; numero = refPieceFf(f.type, f.number); statut = libelleStatutFf(f.type, f.status) ?? STATUTS_FF[f.status]?.label ?? f.status;
    fournisseur = f.supplier; date = f.date; reference = f.supplierRef ?? ""; refLabel = f.type === "facture" ? "N° de facture du fournisseur" : f.type === "retour" ? "N° du bon de retour" : "N° d'avoir fournisseur"; prevue = f.dueDate ?? ""; note = f.note ?? "";
    doc = "facture"; nature = f.type === "facture" ? "achat_facture" : f.type === "retour" ? "achat_retour" : "achat_avoir"; qtyLabel = f.type === "retour" || f.type === "avoir_stock" ? "Rendu" : "Quantité"; pied = f.pied; infos = f.infos ?? {};
    lignes = f.lines.map((l) => ({ productId: l.productId, qty: l.qty, costCents: l.unitCostCents, ecoCents: l.ecoCents }));
  }
  const products = await productsForLines(T);
  return (
    <>
      <div className="row">
        <h1>{titre} {numero}</h1>
        <CrumbExtra texte={`${titre} ${numero}`} />
        <span className="badge" style={{ background: "#eef2f6", color: "#344054" }}>{statut}</span>
        <span className="spacer" />
        <span className="muted">Lecture seule</span>
        <Link className="btn" href={`/app/achats/modification`}>Modification</Link>
      </div>
      <div className="card entete" style={{ marginBottom: ".4rem" }}>
        <div className="field"><label>Fournisseur</label><input value={fournisseur} readOnly /></div>
        <div className="field"><label>{reference || refLabel ? refLabel : ""}</label><input value={reference} readOnly /></div>
        <div className="field"><label>Date</label><input value={fr(date)} readOnly /></div>
        {prevue && <div className="field"><label>{sp.type === "commande" || sp.type === "annonce" ? "Livraison prévue le" : "Échéance"}</label><input value={fr(prevue)} readOnly /></div>}
        {infos.etablissement && <div className="field"><label>Établissement</label><input value={infos.etablissement} readOnly /></div>}
        {infos.commercial && <div className="field"><label>Commercial</label><input value={infos.commercial} readOnly /></div>}
        {infos.refInterne && <div className="field"><label>Réf. interne</label><input value={infos.refInterne} readOnly /></div>}
        {note && <div className="field large"><label>Remarque</label><input value={note} readOnly /></div>}
      </div>
      <h3 className="titre-lignes">Articles</h3>
      <LinesEditor dimOpts={dimOptions(tenant.settings, tenant.metier)} products={products} initial={lignes} readOnly qtyLabel={qtyLabel} infoLabel={infoLabel}
        pied={{ zones: taxesNature(tenant.settings.company, nature), remise: true, port: true, acompte: true, tva: true, initial: pied as never, tauxTva: tenant.settings.vatRates, imprimer: `/app/achats/imprimer?doc=${doc}&id=${id}`, fermer: retour }} />
    </>
  );
}
