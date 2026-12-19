import { FUSEAU } from "@/lib/fuseau";
import { TYPES_FF, refPieceFf } from "@/lib/factures-fournisseurs";
import { texteInfos } from "@/lib/infos";
import { etablissementsFor } from "@/lib/societe";
import { calculPied } from "@/lib/pied";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { ORDER_STATUS, ref, tarifsDe } from "@/lib/achats";
import { shopLines } from "@/lib/ticket";
import { betweenDays } from "@/lib/periode";
import { bornes } from "@/lib/analyses";
import { ApercuBarre } from "@/components/ApercuBarre";
import { emetteurDe, type DocData } from "@/lib/documents";
import { DocImpression } from "@/components/DocImpression";
import { retourSur } from "@/lib/apercu";

type SP = { retour?: string; doc?: string; id?: string; du?: string; au?: string; fournisseur?: string; modele?: string };
const notesFrais = (f: Record<string, number>) => [["frais", "Frais"], ["taxes", "Taxes"], ["eco", "Éco-participation"]].filter(([k]) => f[k]).map(([k, l]) => `${l} : ${(f[k] / 100).toFixed(2).replace(".", ",")} €.`);
const jour = (d: Date) => d.toLocaleDateString("fr-FR", { timeZone: FUSEAU });

/** Documents d'achat imprimables : bon de commande, journal des achats, reliquats. */
export default async function ImprimerAchats({ searchParams }: { searchParams: Promise<SP> }) {
  const { tenant, d: droits } = await requireRight("gestion");
  const sp = await searchParams;
  if (sp.doc === "annonce" && sp.id) {
    const a = await db.query.annonces.findFirst({ where: and(eq(schema.annonces.id, sp.id), eq(schema.annonces.tenantId, tenant.id)) });
    if (a) {
      const prods = await db.query.products.findMany({ where: eq(schema.products.tenantId, tenant.id), columns: { id: true, sku: true, profile: true } });
      const pm = new Map(prods.map((p) => [p.id, p]));
      const { emetteur, logoUrl } = emetteurDe(tenant);
      const ht = a.lines.reduce((s, l) => s + Math.round(l.qty * (l.unitCostCents ?? 0)), 0);
      const data: DocData = {
        nature: "annonce", numero: "AL" + String(a.number).padStart(5, "0"), date: jour(a.createdAt),
        echeance: a.expectedDate ? a.expectedDate.split("-").reverse().join("/") : undefined, reference: a.reference || undefined, emetteur,
        destinataire: { titre: "Fournisseur", nom: a.supplier, adresse: [] },
        lignes: a.lines.map((l) => { const p = pm.get(l.productId); const m = Math.round(l.qty * (l.unitCostCents ?? 0)); return { code: p?.sku ?? "", ref: (p && tarifsDe(p.profile)[a.supplier]?.ref) || "", designation: l.name, qte: l.qty, puCents: l.unitCostCents, htCents: m, ttcCents: m }; }),
        totaux: { htCents: ht, tvaCents: 0, ttcCents: ht, parTaux: [] },
        notes: a.note ? [`Remarque : ${a.note}`] : [],
      };
      return <DocImpression company={tenant.settings.company} nature="annonce" data={data} logoUrl={logoUrl} modeleId={sp.modele} gerant={droits.gerant} retour={retourSur(sp.retour)} />;
    }
  }
  if (sp.doc === "facture" && sp.id) {
    const ff = await db.query.facturesFournisseurs.findFirst({ where: and(eq(schema.facturesFournisseurs.id, sp.id), eq(schema.facturesFournisseurs.tenantId, tenant.id)) });
    if (ff) {
      const prods = await db.query.products.findMany({ where: eq(schema.products.tenantId, tenant.id), columns: { id: true, sku: true, profile: true } });
      const pm = new Map(prods.map((p) => [p.id, p]));
      const { emetteur, logoUrl } = emetteurDe(tenant);
      const taux = new Map<number, { baseCents: number; tvaCents: number }>();
      for (const l of ff.lines) { const b = Math.round(l.qty * l.unitCostCents); const t = taux.get(l.vatRate) ?? { baseCents: 0, tvaCents: 0 }; t.baseCents += b; taux.set(l.vatRate, t); }
      for (const [r, t] of taux) t.tvaCents = Math.round((t.baseCents * r) / 10000);
      const pf = calculPied([...taux].map(([r, t]) => [r, t.baseCents] as [number, number]), ff.pied);
      const pn: string[] = [];
      if (pf.remiseCents) pn.push(`Remise ${ff.pied.remisePct} % : −${(pf.remiseCents / 100).toFixed(2).replace(".", ",")} € HT`);
      if (pf.port) pn.push(`Port : ${(pf.port / 100).toFixed(2).replace(".", ",")} € HT`);
      pn.push(...notesFrais(pf.frais));
      if (pf.acompte) pn.push(`Acompte : ${(pf.acompte / 100).toFixed(2).replace(".", ",")} € · Net à payer : ${(pf.net / 100).toFixed(2).replace(".", ",")} €`);
      if (ff.type !== "facture") pn.unshift(`${TYPES_FF[ff.type as "avoir"].label}${ff.type === "avoir_stock" ? " : marchandise retournée" : ff.type === "retour" ? " : marchandise sortie du stock" : " : sans retour de marchandise"}.`);
      const data: DocData = {
        nature: ff.type === "facture" ? "achat_facture" : ff.type === "retour" ? "achat_retour" : "achat_avoir", numero: refPieceFf(ff.type, ff.number), date: ff.date.split("-").reverse().join("/"),
        echeance: ff.dueDate ? ff.dueDate.split("-").reverse().join("/") : undefined, reference: ff.supplierRef || undefined, emetteur,
        destinataire: { titre: "Fournisseur", nom: ff.supplier, adresse: [] },
        lignes: ff.lines.map((l) => { const p = pm.get(l.productId); const m = Math.round(l.qty * l.unitCostCents); return { code: p?.sku ?? "", ref: (p && tarifsDe(p.profile)[ff.supplier]?.ref) || "", designation: l.name, qte: l.qty, puCents: l.unitCostCents, tvaRate: l.vatRate, htCents: m, ttcCents: m + Math.round((m * l.vatRate) / 10000) }; }),
        totaux: { htCents: ff.totalHtCents, tvaCents: ff.totalTvaCents, ttcCents: ff.totalTtcCents, parTaux: pf.parTaux.map((t) => ({ taux: t.taux, baseCents: t.base, tvaCents: t.tva })) },
        notes: [...pn, ...(ff.note ? [`Remarque : ${ff.note}`] : [])],
      };
      return <DocImpression company={tenant.settings.company} nature={data.nature} data={data} logoUrl={logoUrl} modeleId={sp.modele} gerant={droits.gerant} retour={retourSur(sp.retour)} />;
    }
  }
  // Bon de commande et bon de réception : mis en page avec le modèle de document choisi (Paramètres › Documents).
  if ((sp.doc === "commande" || sp.doc === "reception") && sp.id) {
    const piece = sp.doc === "commande"
      ? await db.query.purchaseOrders.findFirst({ where: and(eq(schema.purchaseOrders.id, sp.id), eq(schema.purchaseOrders.tenantId, tenant.id)) })
      : await db.query.receptions.findFirst({ where: and(eq(schema.receptions.id, sp.id), eq(schema.receptions.tenantId, tenant.id)) });
    if (piece) {
      const prods = await db.query.products.findMany({ where: eq(schema.products.tenantId, tenant.id), columns: { id: true, sku: true, profile: true, vatRate: true } });
      const pm = new Map(prods.map((p) => [p.id, p]));
      const { emetteur, logoUrl } = emetteurDe(tenant);
      const ht = piece.lines.reduce((s, l) => s + Math.round(l.qty * (l.unitCostCents ?? 0)), 0);
      const commande = sp.doc === "commande" && "expectedDate" in piece ? piece : null;
      const reception = sp.doc === "reception" && "deliveryNote" in piece ? piece : null;
      // Commande : pied de pièce (remise globale, port, acompte) et TVA par taux des articles.
      const tvaDe = new Map(prods.map((p) => [p.id, p.vatRate]));
      const basesCmd = new Map<number, number>();
      for (const l of piece.lines) { const t = tvaDe.get(l.productId) ?? 2000; basesCmd.set(t, (basesCmd.get(t) ?? 0) + Math.round(l.qty * (l.unitCostCents ?? 0))); }
      const piedPiece = piece.pied ?? {};
      const piedCmd = calculPied([...basesCmd.entries()], piedPiece);
      const data: DocData = {
        nature: commande ? "achat_commande" : "reception",
        numero: ref(commande ? "C" : "R", piece.number),
        date: jour(piece.createdAt),
        echeance: commande?.expectedDate ? commande.expectedDate.split("-").reverse().join("/") : undefined,
        reference: reception?.deliveryNote || undefined,
        emetteur,
        destinataire: { titre: "Fournisseur", nom: piece.supplier, adresse: [] },
        lignes: piece.lines.map((l) => {
          const p = pm.get(l.productId);
          const m = Math.round(l.qty * (l.unitCostCents ?? 0));
          return { code: p?.sku ?? "", ref: (p && tarifsDe(p.profile)[piece.supplier]?.ref) || "", designation: l.name, qte: l.qty, puCents: l.unitCostCents, htCents: m, ttcCents: m };
        }),
        totaux: piedCmd ? { htCents: piedCmd.htNet, tvaCents: piedCmd.tva, ttcCents: piedCmd.ttc, parTaux: piedCmd.parTaux.map((t) => ({ taux: t.taux, baseCents: t.base, tvaCents: t.tva })) } : { htCents: ht, tvaCents: 0, ttcCents: ht, parTaux: [] },
        notes: [
          ...(piedCmd?.remiseCents ? [`Remise globale ${(piedPiece.remisePct ?? 0).toLocaleString("fr-FR")} % : −${euros(piedCmd.remiseCents)} HT.`] : []),
          ...(piedCmd?.port ? [`Port : ${euros(piedCmd.port)} HT.`] : []),
          ...notesFrais(piedCmd.frais),
          ...(piedCmd?.acompte ? [`Acompte versé : ${euros(piedCmd.acompte)} · Net à payer : ${euros(piedCmd.net)}.`] : []),
          ...(texteInfos(piece.infos, (c) => etablissementsFor(tenant.settings).etablissements.find((e) => e.code === c)?.name) ? [texteInfos(piece.infos, (c) => etablissementsFor(tenant.settings).etablissements.find((e) => e.code === c)?.name)!] : []),
          ...(commande?.note ? [`Remarque : ${commande.note}`] : []),
        ],
      };
      return <DocImpression company={tenant.settings.company} nature={data.nature} data={data} logoUrl={logoUrl} modeleId={sp.modele} gerant={droits.gerant} retour={retourSur(sp.retour)} />;
    }
  }
  const entete = (
    <header className="pa-head">
      <div><b>{tenant.name}</b>{shopLines(tenant.settings).map((l, i) => <div key={i}>{l}</div>)}</div>
      <div className="no-print"><ApercuBarre cible=".pa-page" fichier={`achats-${sp.doc ?? "edition"}`} /></div>
    </header>
  );
  let corps: React.ReactNode = <p>Document inconnu.</p>;

  if (sp.doc === "commande" && sp.id) {
    const o = await db.query.purchaseOrders.findFirst({ where: and(eq(schema.purchaseOrders.id, sp.id), eq(schema.purchaseOrders.tenantId, tenant.id)) });
    if (o) {
      const prods = await db.query.products.findMany({ where: eq(schema.products.tenantId, tenant.id), columns: { id: true, sku: true, profile: true } });
      const pm = new Map(prods.map((p) => [p.id, p]));
      const total = o.lines.reduce((s, l) => s + Math.round(l.qty * (l.unitCostCents ?? 0)), 0);
      corps = (
        <>
          <h1>Bon de commande {ref("C", o.number)}</h1>
          <div className="pa-meta">
            <div><small>Fournisseur</small><b>{o.supplier}</b></div>
            <div><small>Date</small>{jour(o.createdAt)}</div>
            <div><small>Livraison souhaitée</small>{o.expectedDate ? o.expectedDate.split("-").reverse().join("/") : "—"}</div>
            <div><small>Statut</small>{ORDER_STATUS[o.status]?.label}</div>
          </div>
          <table className="pa-table">
            <thead><tr><th>Réf. fournisseur</th><th>Code</th><th>Désignation</th><th className="num">Quantité</th><th className="num">PU HT</th><th className="num">Montant HT</th></tr></thead>
            <tbody>
              {o.lines.map((l) => {
                const p = pm.get(l.productId);
                return (
                  <tr key={l.productId}>
                    <td>{(p && tarifsDe(p.profile)[o.supplier]?.ref) || ""}</td><td>{p?.sku ?? ""}</td><td>{l.name}</td>
                    <td className="num">{l.qty.toLocaleString("fr-FR")}</td><td className="num">{l.unitCostCents != null ? euros(l.unitCostCents) : ""}</td>
                    <td className="num">{euros(Math.round(l.qty * (l.unitCostCents ?? 0)))}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot><tr><th colSpan={5} className="num">Total HT</th><th className="num">{euros(total)}</th></tr></tfoot>
          </table>
          {o.note && <p><small>Remarque :</small> {o.note}</p>}
        </>
      );
    }
  } else if (sp.doc === "journal") {
    const { from, to } = bornes("perso", sp.du, sp.au);
    const recs = (await db.query.receptions.findMany({ where: and(eq(schema.receptions.tenantId, tenant.id), betweenDays(schema.receptions.createdAt, from, to)), orderBy: desc(schema.receptions.createdAt) }))
      .filter((r) => !sp.fournisseur || r.supplier === sp.fournisseur).reverse();
    const mt = (r: (typeof recs)[number]) => r.lines.reduce((s, l) => s + Math.round(l.qty * (l.unitCostCents ?? 0)), 0);
    const parFour = new Map<string, number>();
    for (const r of recs) parFour.set(r.supplier, (parFour.get(r.supplier) ?? 0) + mt(r));
    corps = (
      <>
        <h1>Journal des achats</h1>
        <p>Réceptions du {from.split("-").reverse().join("/")} au {to.split("-").reverse().join("/")}{sp.fournisseur ? ` — ${sp.fournisseur}` : ""}</p>
        <table className="pa-table">
          <thead><tr><th>Date</th><th>N°</th><th>Fournisseur</th><th>Bon de livraison</th><th className="num">Quantité</th><th className="num">Montant HT</th></tr></thead>
          <tbody>
            {recs.map((r) => (
              <tr key={r.id}><td>{jour(r.createdAt)}</td><td>{ref("R", r.number)}</td><td>{r.supplier}</td><td>{r.deliveryNote ?? ""}</td><td className="num">{r.lines.reduce((s, l) => s + l.qty, 0).toLocaleString("fr-FR")}</td><td className="num">{euros(mt(r))}</td></tr>
            ))}
            {!recs.length && <tr><td colSpan={6}>Aucune réception sur la période.</td></tr>}
          </tbody>
          <tfoot><tr><th colSpan={5} className="num">Total HT</th><th className="num">{euros(recs.reduce((s, r) => s + mt(r), 0))}</th></tr></tfoot>
        </table>
        {parFour.size > 1 && (
          <table className="pa-table" style={{ width: "auto", marginTop: "1rem" }}>
            <thead><tr><th>Récapitulatif par fournisseur</th><th className="num">Montant HT</th></tr></thead>
            <tbody>{[...parFour.entries()].sort((a, b) => b[1] - a[1]).map(([f, m]) => <tr key={f}><td>{f}</td><td className="num">{euros(m)}</td></tr>)}</tbody>
          </table>
        )}
      </>
    );
  } else if (sp.doc === "inventaire" && sp.id) {
    // Feuille de comptage (sans quantités) ou état des écarts d'un inventaire (GYL 10 déc.).
    const inv = await db.query.inventories.findFirst({ where: and(eq(schema.inventories.id, sp.id), eq(schema.inventories.tenantId, tenant.id)) });
    if (inv) {
      const ecarts = sp.fournisseur === "ecarts";
      const lignes = [...inv.lines].sort((a, b) => (a.category ?? "").localeCompare(b.category ?? "", "fr") || a.name.localeCompare(b.name, "fr"));
      corps = (
        <>
          <h1>{ecarts ? "État des écarts d'inventaire" : "Feuille de comptage"}</h1>
          <p>Inventaire {ref("I", inv.number)} · {inv.label} · {inv.type === "total" ? "inventaire total" : "inventaire tournant"}{inv.dateInventaire ? ` du ${inv.dateInventaire.split("-").reverse().join("/")}` : ""} · stock bloqué le {inv.createdAt.toLocaleString("fr-FR", { timeZone: FUSEAU })}</p>
          <table className="pa-table">
            <thead>{ecarts
              ? <tr><th>Code</th><th>Article</th><th>Catégorie</th><th className="num">Stock bloqué</th><th className="num">Compté</th><th className="num">Mouvements</th><th className="num">Retenu</th><th className="num">Écart</th></tr>
              : <tr><th>Code</th><th>Article</th><th>Catégorie</th><th className="num" style={{ width: "22%" }}>Quantité comptée</th></tr>}
            </thead>
            <tbody>
              {lignes.map((l) => {
                if (!ecarts) return <tr key={l.productId}><td>{l.sku ?? ""}</td><td>{l.name}</td><td>{l.category ?? ""}</td><td style={{ borderBottom: "1px solid #999" }} /></tr>;
                const r = l.counted === null ? null : Math.round((l.counted + (l.mvt ?? 0)) * 1000) / 1000;
                const e = r === null ? null : Math.round((r - l.expected - (l.mvt ?? 0)) * 1000) / 1000;
                return <tr key={l.productId}><td>{l.sku ?? ""}</td><td>{l.name}</td><td>{l.category ?? ""}</td><td className="num">{l.expected}</td><td className="num">{l.counted ?? "—"}</td><td className="num">{l.mvt ?? 0}</td><td className="num">{r ?? "—"}</td><td className="num">{e ?? "—"}</td></tr>;
              })}
            </tbody>
          </table>
        </>
      );
    }
  } else if (sp.doc === "reliquats") {
    const orders = (await db.query.purchaseOrders.findMany({ where: eq(schema.purchaseOrders.tenantId, tenant.id), orderBy: desc(schema.purchaseOrders.number) }))
      .filter((o) => (o.status === "envoyee" || o.status === "partielle") && (!sp.fournisseur || o.supplier === sp.fournisseur));
    corps = (
      <>
        <h1>Commandes en attente</h1>
        <p>Quantités commandées non encore reçues{sp.fournisseur ? ` — ${sp.fournisseur}` : ""}, au {jour(new Date())}</p>
        <table className="pa-table">
          <thead><tr><th>Commande</th><th>Fournisseur</th><th>Livraison prévue</th><th>Article</th><th className="num">Commandé</th><th className="num">Reçu</th><th className="num">Reste</th></tr></thead>
          <tbody>
            {orders.flatMap((o) => o.lines.filter((l) => l.qty > l.received).map((l) => (
              <tr key={o.id + l.productId}><td>{ref("C", o.number)}</td><td>{o.supplier}</td><td>{o.expectedDate ? o.expectedDate.split("-").reverse().join("/") : ""}</td><td>{l.name}</td><td className="num">{l.qty}</td><td className="num">{l.received}</td><td className="num">{Math.round((l.qty - l.received) * 1000) / 1000}</td></tr>
            )))}
            {!orders.length && <tr><td colSpan={7}>Aucune commande en attente.</td></tr>}
          </tbody>
        </table>
      </>
    );
  }
  return <main className="pa-page">{entete}{corps}</main>;
}
