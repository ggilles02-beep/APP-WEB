import Link from "next/link";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { propositionsParFournisseur } from "@/lib/achats";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { ref } from "@/lib/achats";
import { refPieceFf, resteAFacturer } from "@/lib/factures-fournisseurs";
import { LigneClic } from "@/components/LigneClic";
import { avoirsDeja, restesApres } from "@/lib/avoirs-reste";
import { genererCommandeFournisseur, genererCommandes } from "../actions";

const dateFr = (d: Date | string | null | undefined) => (d ? (typeof d === "string" ? d.split("-").reverse().join("/") : d.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })) : "—");

/** Génération des commandes fournisseurs : propositions de réassort regroupées par fournisseur principal. */
export default async function Generation({ searchParams }: { searchParams: Promise<{ err?: string; bloc?: string; ok?: string }> }) {
  const { tenant, ecrire } = await requireRight("gestion");
  const { err, bloc, ok } = await searchParams;
  // Un seul bloc (écran de saisie unique : facture fournisseur, commandes depuis le réassort).
  const voir = (b: string) => !bloc || bloc === b;
  const groupes = await propositionsParFournisseur(tenant);
  const [dernier] = await db.select({ n: sql<number>`coalesce(max(${schema.purchaseOrders.number}), 0)::int` }).from(schema.purchaseOrders).where(eq(schema.purchaseOrders.tenantId, tenant.id));
  const [cdes, ans, recs] = await Promise.all([
    db.query.purchaseOrders.findMany({ where: and(eq(schema.purchaseOrders.tenantId, tenant.id), inArray(schema.purchaseOrders.status, ["envoyee", "partielle"])), orderBy: desc(schema.purchaseOrders.number), limit: 200 }),
    db.query.annonces.findMany({ where: and(eq(schema.annonces.tenantId, tenant.id), inArray(schema.annonces.status, ["annoncee", "partielle"])), orderBy: desc(schema.annonces.number), limit: 200 }),
    db.query.receptions.findMany({ where: eq(schema.receptions.tenantId, tenant.id), orderBy: desc(schema.receptions.number), limit: 300 }),
  ]);
  // GYL 11 déc. : facture → avoirs dans la Génération ; commande → annonce retirée (GYL, soir).
  const retours = voir("retours") ? await db.query.facturesFournisseurs.findMany({ where: and(eq(schema.facturesFournisseurs.tenantId, tenant.id), eq(schema.facturesFournisseurs.type, "retour"), eq(schema.facturesFournisseurs.status, "a_payer")), orderBy: desc(schema.facturesFournisseurs.number), limit: 200 }) : [];
  const ffs = voir("factures") ? await db.query.facturesFournisseurs.findMany({ where: and(eq(schema.facturesFournisseurs.tenantId, tenant.id), eq(schema.facturesFournisseurs.type, "facture"), inArray(schema.facturesFournisseurs.status, ["a_payer", "payee"])), orderBy: desc(schema.facturesFournisseurs.number), limit: 200 }) : [];
  // Une facture entièrement reprise dans un avoir d'une nature ne propose plus ce bouton (GYL 11 déc.).
  const [dejaStock, dejaFin] = voir("factures") ? await Promise.all([avoirsDeja(tenant.id, "avoir_stock"), avoirsDeja(tenant.id, "avoir")]) : [new Map(), new Map()];
  const ffsRestes = ffs.map((x) => ({ x, stock: restesApres(dejaStock, x.id, x.lines).length > 0, fin: restesApres(dejaFin, x.id, x.lines).length > 0 })).filter((r) => r.stock || r.fin);
  const aFacturer = recs.map((r) => ({ r, reste: r.lines.reduce((s, l) => s + resteAFacturer(l), 0), montant: r.lines.reduce((s, l) => s + Math.round(resteAFacturer(l) * (l.unitCostCents ?? 0)), 0) })).filter((x) => x.reste > 0);
  const resteCde = (l: { qty: number; received: number }) => Math.max(0, l.qty - (l.received ?? 0));
  const resteAn = (l: { qty: number; recu: number }) => Math.max(0, l.qty - (l.recu ?? 0));
  return (
    <>
      {!bloc && <h1>Génération de pièces d&apos;achat</h1>}
      {voir("annonces") && <>
      <h2 id="annonces">Annonces de livraison → réceptions</h2>
      {ans.length ? (
        <table className="list an-liste">
          <thead><tr><th>Annonce</th><th>Date</th><th>Fournisseur</th><th>Livraison prévue</th><th className="num">Lignes</th><th className="num">Reste à recevoir</th></tr></thead>
          <tbody>{ans.map((a) => (
            <LigneClic key={a.id} href={`/app/stock/receptions/fiche?annonce=${a.id}`}>
              <td><b>{ref("AL", a.number)}</b></td><td>{dateFr(a.createdAt)}</td><td>{a.supplier}</td><td>{dateFr(a.expectedDate)}</td><td className="num">{a.lines.length}</td><td className="num">{a.lines.reduce((s, l) => s + resteAn(l), 0).toLocaleString("fr-FR")}</td>
            </LigneClic>
          ))}</tbody>
        </table>
      ) : <p className="card muted">Aucune annonce de livraison en attente.</p>}
      </>}
      {voir("commandes") && <>
      <h2 id="commandes">Commandes → réceptions</h2>
      {cdes.length ? (
        <table className="list an-liste">
          <thead><tr><th>Commande</th><th>Date</th><th>Fournisseur</th><th>Livraison prévue</th><th className="num">Lignes</th><th className="num">Reste à recevoir</th></tr></thead>
          <tbody>{cdes.map((c) => (
            <LigneClic key={c.id} href={`/app/stock/receptions/fiche?commande=${c.id}`}>
              <td><b>{ref("C", c.number)}</b></td><td>{dateFr(c.createdAt)}</td><td>{c.supplier}</td><td>{dateFr(c.expectedDate)}</td><td className="num">{c.lines.length}</td><td className="num">{c.lines.reduce((s, l) => s + resteCde(l), 0).toLocaleString("fr-FR")}</td>
            </LigneClic>
          ))}</tbody>
        </table>
      ) : <p className="card muted">Aucune commande envoyée en attente de réception.</p>}
      </>}
      {voir("receptions") && <>
      <h2 id="receptions">{bloc === "receptions" ? "Ou générer la facture depuis des réceptions" : "Réceptions → factures fournisseurs"}</h2>
      {aFacturer.length ? (
        <table className="list an-liste">
          <thead><tr><th>Réception</th><th>Date</th><th>Fournisseur</th><th className="num">Lignes</th><th className="num">Qté à facturer</th><th className="num">Montant HT à facturer</th></tr></thead>
          <tbody>{aFacturer.map(({ r, reste, montant }) => (
            <LigneClic key={r.id} href={`/app/achats/factures/fiche?receptions=${r.id}`}>
              <td><b>{ref("R", r.number)}</b></td><td>{dateFr(r.createdAt)}</td><td>{r.supplier}</td><td className="num">{r.lines.length}</td><td className="num">{reste.toLocaleString("fr-FR")}</td><td className="num">{euros(montant)}</td>
            </LigneClic>
          ))}</tbody>
        </table>
      ) : <p className="card muted">Toutes les réceptions sont facturées.</p>}
      </>}
      {voir("factures") && <>
      <h2 id="factures">Factures fournisseurs → avoirs</h2>
      {ffsRestes.length ? (
        <table className="list an-liste">
          <thead><tr><th>Facture</th><th>Date</th><th>Fournisseur</th><th>N° fournisseur</th><th className="num">Lignes</th><th className="num">Montant TTC</th><th /></tr></thead>
          <tbody>{ffsRestes.map(({ x, stock, fin }) => (
            <tr key={x.id}>
              <td><b>{refPieceFf(x.type, x.number)}</b></td><td>{dateFr(x.date)}</td><td>{x.supplier}</td><td>{x.supplierRef ?? "—"}</td><td className="num">{x.lines.length}</td><td className="num">{euros(x.totalTtcCents)}</td>
              <td className="num">{ecrire && <>{stock && <Link className="btn btn-sm" href={`/app/achats/saisie?type=avoir_stock&depuis=${x.id}`}>Avoir sur stock</Link>} {fin && <Link className="btn btn-sm" href={`/app/achats/saisie?type=avoir&depuis=${x.id}`}>Avoir financier</Link>}</>}</td>
            </tr>
          ))}</tbody>
        </table>
      ) : <p className="card muted">Aucune facture fournisseur.</p>}
      </>}
      {voir("retours") && <>
      <h2 id="retours">Retours fournisseurs → avoirs</h2>
      {retours.length ? (
        <table className="list an-liste">
          <thead><tr><th>Retour</th><th>Date</th><th>Fournisseur</th><th className="num">Lignes</th><th className="num">Montant TTC</th><th /></tr></thead>
          <tbody>{retours.map((x) => (
            <tr key={x.id}>
              <td><b>{refPieceFf(x.type, x.number)}</b></td><td>{dateFr(x.date)}</td><td>{x.supplier}</td><td className="num">{x.lines.length}</td><td className="num">{euros(x.totalTtcCents)}</td>
              <td className="num">{ecrire && <><Link className="btn btn-sm" href={`/app/achats/saisie?type=avoir_stock&depuis=${x.id}`}>Avoir sur stock</Link> <Link className="btn btn-sm" href={`/app/achats/saisie?type=avoir&depuis=${x.id}`}>Avoir financier</Link></>}</td>
            </tr>
          ))}</tbody>
        </table>
      ) : <p className="card muted">Aucun retour fournisseur à créditer.</p>}
      </>}
      {voir("reassort") && <>
      <h2 id="reassort">Réassort → commandes fournisseurs</h2>
      {err === "vide" && <p className="error">Coche au moins un fournisseur.</p>}
      {ok && <p className="ok">{ok}</p>}
      <form action={genererCommandes}>
        <input type="hidden" name="bloc" value={bloc ?? ""} />
        {groupes.map((g, i) => (
          <details key={g.fournisseur} className="card ach-groupe" open={groupes.length <= 3}>
            <summary>
              <label><input type="checkbox" name="fournisseur" value={g.fournisseur} defaultChecked /> <b>{g.fournisseur}</b></label>
              <span className="muted"> · {g.lignes.length} article(s) · {euros(g.lignes.reduce((s, l) => s + Math.round(l.qty * (l.costCents ?? 0)), 0))} HT</span>
              <span className="spacer" />
              {ecrire && <>
                <span className="badge" title="Numéro de la commande qui sera créée (dans l'ordre de la liste)">{ref("C", (dernier?.n ?? 0) + 1 + i)}</span>
                <button className="btn btn-primary btn-sm" formAction={genererCommandeFournisseur.bind(null, g.fournisseur)} title={`Générer la commande de ${g.fournisseur}`}>Générer</button>
              </>}
            </summary>
            <table className="list an-liste">
              <thead><tr><th>Article</th><th>Code</th><th className="num">Stock</th><th className="num">En commande</th><th className="num">À commander</th><th className="num">Prix d&apos;achat HT</th><th className="num">Montant HT</th></tr></thead>
              <tbody>
                {g.lignes.map((l) => (
                  <tr key={l.productId}>
                    <td>{l.name}</td><td>{l.sku ?? "—"}</td>
                    <td className="num" style={{ color: l.stock <= 0 ? "#dc2626" : "#d97706" }}>{l.stock}</td>
                    <td className="num">{l.ordered || "—"}</td><td className="num">{l.qty}</td>
                    <td className="num">{l.costCents != null ? euros(l.costCents) : "—"}</td>
                    <td className="num">{euros(Math.round(l.qty * (l.costCents ?? 0)))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        ))}
        {!groupes.length && <p className="card muted">Rien à commander : tous les articles sont au-dessus du seuil d&apos;alerte.</p>}
        {groupes.length > 0 && ecrire && <div className="soc-actions" style={{ marginTop: ".5rem" }}><button className="btn btn-primary">Générer les commandes cochées</button></div>}
      </form>
      </>}
    </>
  );
}
