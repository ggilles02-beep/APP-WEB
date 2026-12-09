import Link from "next/link";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { refDoc, statut, TYPES, type TypeDoc } from "@/lib/negoce";
import { AffectationLignes } from "@/components/AffectationLignes";
import { genererPiece } from "../../actions";

/** Libellés de chaque génération : pièce d'origine, colonne « déjà fait », pièce générée. */
const OPS: Record<string, { de: TypeDoc[]; vers: TypeDoc; source: string; deja: string; titre: string; groupe?: boolean; statuts: string[] }> = {
  devis_commande: { de: ["devis"], vers: "commande", source: "Devisé", deja: "Déjà commandé", titre: "Devis → commande", statuts: ["brouillon", "envoye", "accepte"] },
  proforma_commande: { de: ["proforma"], vers: "commande", source: "Proforma", deja: "Déjà commandé", titre: "Proforma → commande", statuts: ["brouillon", "envoye", "accepte"] },
  proforma_facture: { de: ["proforma"], vers: "facture", source: "Proforma", deja: "Déjà transformé", titre: "Proforma → facture", statuts: ["brouillon", "envoye"] },
  commande_preparation: { de: ["commande"], vers: "preparation", source: "Commandé", deja: "Déjà préparé ou livré", titre: "Commande → bon de préparation", statuts: ["en_cours", "partielle"] },
  preparations_livraison: { de: ["preparation"], vers: "livraison", source: "Préparé", deja: "Déjà livré", titre: "Préparation → bon de livraison", statuts: ["a_preparer", "preparee"] },
  commande_livraison: { de: ["commande"], vers: "livraison", source: "Commandé", deja: "Déjà livré", titre: "Commande → bon de livraison", statuts: ["en_cours", "partielle"] },
  livraisons_facture: { de: ["livraison"], vers: "facture", source: "Livré", deja: "Déjà facturé", titre: "Livraisons → facture", groupe: true, statuts: ["livree"] },
  commande_facture: { de: ["commande"], vers: "facture", source: "Commandé", deja: "Déjà livré ou facturé", titre: "Commande → facture directe", statuts: ["en_cours", "partielle"] },
  retours_avoir: { de: ["retour"], vers: "avoir", source: "Retourné", deja: "Déjà crédité", titre: "Retours → avoir", groupe: true, statuts: ["recu"] },
};

export default async function GenererPiece({ searchParams }: { searchParams: Promise<{ op?: string; ids?: string; err?: string }> }) {
  const { tenant, ecrire } = await requireRight("gestion");
  const sp = await searchParams;
  const o = OPS[sp.op ?? ""];
  const ids = (sp.ids ?? "").split(",").filter(Boolean);
  if (!o || !ids.length) return <p className="error">Choisis une pièce dans <Link href="/app/negoce/generation">Génération</Link>.</p>;
  const pieces = (await db.query.salesDocs.findMany({ where: and(eq(schema.salesDocs.tenantId, tenant.id), inArray(schema.salesDocs.id, ids)), orderBy: asc(schema.salesDocs.number) }))
    .filter((d) => o.de.includes(d.type as TypeDoc) && o.statuts.includes(d.status));
  if (!pieces.length) return <p className="error">Cette pièce n&apos;est plus à générer. <Link href="/app/negoce/generation">Retour à la génération</Link></p>;
  const client = pieces[0].customerId ?? pieces[0].customerName;
  const autres = o.groupe
    ? (await db.query.salesDocs.findMany({ where: and(eq(schema.salesDocs.tenantId, tenant.id), inArray(schema.salesDocs.type, o.de), inArray(schema.salesDocs.status, o.statuts)), orderBy: asc(schema.salesDocs.number) }))
        .filter((d) => (d.customerId ?? d.customerName) === client && !ids.includes(d.id))
    : [];
  const lignes = pieces.flatMap((d) => d.lines.map((l, i) => ({
    cle: `${d.id}:${i}`, code: l.sku, designation: pieces.length > 1 ? `${refDoc(d.type, d.number)} · ${l.name}` : l.name,
    source: l.qty, deja: l.done ?? 0, prixCents: Math.round(l.priceCents * (1 - (l.remisePct || 0) / 100)),
  })));
  return (
    <>
      <h1>{o.titre}</h1>
      <p className="muted" style={{ marginTop: "-.5rem" }}>
        {pieces[0].customerName} · {pieces.map((d) => { const st = statut(d.type, d.status); return <span key={d.id} style={{ marginRight: ".6rem" }}><Link href={`/app/negoce/fiche?id=${d.id}`}>{refDoc(d.type, d.number)}</Link> <span className="badge" style={{ background: st.bg, color: st.color }}>{st.label}</span> {euros(d.totalHtCents)} HT</span>; })}
      </p>
      <p className="muted">Affecte les quantités à reprendre dans la nouvelle pièce ({TYPES[o.vers].label.toLowerCase()}) (toutes, ou ligne par ligne). La pièce n&apos;est générée qu&apos;à la validation ; le reste pourra être généré plus tard.</p>
      {sp.err === "vide" && <p className="error">Affecte au moins une quantité.</p>}
      {sp.err === "nature" && <p className="error">Cette nature de pièce n&apos;est pas activée.</p>}
      {autres.length > 0 && <p className="muted">Autres pièces de ce client à regrouper : {autres.map((d) => <Link key={d.id} href={`/app/negoce/generation/piece?op=${sp.op}&ids=${[...ids, d.id].join(",")}`} style={{ marginRight: ".5rem" }}>+ {refDoc(d.type, d.number)}</Link>)}</p>}
      {ecrire ? (
        <form action={genererPiece} className="card">
          <input type="hidden" name="op" value={sp.op} />
          <input type="hidden" name="ids" value={pieces.map((d) => d.id).join(",")} />
          <AffectationLignes lignes={lignes} nomQte="aff" libelleSource={o.source} libelleDeja={o.deja} libelleValider={`Valider et générer : ${TYPES[o.vers].label.toLowerCase()}`} />
        </form>
      ) : <p className="muted">Lecture seule.</p>}
    </>
  );
}
