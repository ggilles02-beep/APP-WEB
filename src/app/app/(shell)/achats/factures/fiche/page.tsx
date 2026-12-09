import Link from "next/link";
import { EnteteInfos } from "@/components/EnteteInfos";
import { CrumbExtra } from "@/components/CrumbExtra";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { ref } from "@/lib/achats";
import { euros } from "@/lib/money";
import { AffectationLignes } from "@/components/AffectationLignes";
import { STATUTS_FF, refFf, resteAFacturer } from "@/lib/factures-fournisseurs";
import { creerFactureDirecte, genererFactureFournisseur, traiterFactureFournisseur } from "../actions";
import { LinesEditor } from "@/components/LinesEditor";
import { productsForLines, knownSuppliers } from "@/lib/achats";
import { dimOptions } from "@/lib/dimfiltre";

const auj = () => new Date().toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" });

/** Facture fournisseur : génération depuis une ou plusieurs réceptions (affectation des quantités), puis consultation. */
export default async function FicheFactureFournisseur({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant, ecrire, user } = await requireRight("gestion");
  const sp = await searchParams;
  const ff = sp.id ? await db.query.facturesFournisseurs.findFirst({ where: and(eq(schema.facturesFournisseurs.id, sp.id), eq(schema.facturesFournisseurs.tenantId, tenant.id)) }) : undefined;
  if (ff) {
    const st = STATUTS_FF[ff.status] ?? STATUTS_FF.a_payer;
    const recs = ff.sourceIds.length ? await db.query.receptions.findMany({ where: inArray(schema.receptions.id, ff.sourceIds), columns: { id: true, number: true } }) : [];
    const nRec = new Map(recs.map((r) => [r.id, r.number]));
    return (
      <>
        <div className="row">
          <h1>Facture fournisseur {refFf(ff.number)}</h1>
          <CrumbExtra texte={`Facture ${refFf(ff.number)}`} />
          <span className="badge" style={{ background: st.bg, color: st.color }}>{st.label}</span>
          <span className="spacer" />
          <a className="btn" href={`/app/achats/imprimer?doc=facture&id=${ff.id}`} target="_blank">Imprimer</a>
          <Link className="btn" href="/app/achats/factures">Factures fournisseurs</Link>
        </div>
        {sp.ok && <p className="ok">✅ {sp.ok === "1" ? "Enregistré." : sp.ok}</p>}
        <div className="card" style={{ marginBottom: ".6rem" }}>
          <div className="entete-info">
            <div><div className="muted">Fournisseur</div><b>{ff.supplier}</b></div>
            <div><div className="muted">N° de facture du fournisseur</div>{ff.supplierRef ?? "—"}</div>
            <div><div className="muted">Date</div>{ff.date.split("-").reverse().join("/")}</div>
            <div><div className="muted">Échéance</div>{ff.dueDate ? ff.dueDate.split("-").reverse().join("/") : "—"}</div>
            <div><div className="muted">Réceptions</div>{recs.map((r) => ref("R", r.number)).join(", ") || "—"}</div>
            <div><div className="muted">Total</div><b>{euros(ff.totalHtCents)} HT · {euros(ff.totalTtcCents)} TTC</b></div>
          </div>
        </div>
        <table className="list">
          <thead><tr><th>Réception</th><th>Article</th><th className="num">Quantité</th><th className="num">PU HT</th><th className="num">TVA</th><th className="num">Montant HT</th></tr></thead>
          <tbody>{ff.lines.map((l, i) => <tr key={i}><td>{nRec.has(l.receptionId) ? ref("R", nRec.get(l.receptionId)!) : ""}</td><td>{l.name}</td><td className="num">{l.qty.toLocaleString("fr-FR")}</td><td className="num">{euros(l.unitCostCents)}</td><td className="num">{(l.vatRate / 100).toLocaleString("fr-FR")} %</td><td className="num">{euros(Math.round(l.qty * l.unitCostCents))}</td></tr>)}</tbody>
        </table>
        {ecrire && ff.status === "a_payer" && (
          <div className="row" style={{ gap: ".5rem", marginTop: "1rem" }}>
            <form action={traiterFactureFournisseur}><input type="hidden" name="id" value={ff.id} /><input type="hidden" name="op" value="payee" /><button className="btn btn-primary">Marquer payée</button></form>
            <form action={traiterFactureFournisseur}><input type="hidden" name="id" value={ff.id} /><input type="hidden" name="op" value="annuler" /><button className="btn btn-danger">Annuler la facture</button></form>
          </div>
        )}
      </>
    );
  }
  const ids = (sp.receptions ?? "").split(",").filter(Boolean);
  const recs = ids.length ? await db.query.receptions.findMany({ where: and(eq(schema.receptions.tenantId, tenant.id), inArray(schema.receptions.id, ids)), orderBy: schema.receptions.number }) : [];
  if (!recs.length) {
    // Saisie directe à la ligne (sans réception).
    if (!ecrire) return <p className="muted">Lecture seule.</p>;
    const [products, suppliers] = await Promise.all([productsForLines(tenant.id), knownSuppliers(tenant.id)]);
    return (
      <>
        <h1>Nouvelle facture fournisseur</h1>
        {sp.err && <p className="error">{sp.err}</p>}
        <form action={creerFactureDirecte} className="card">
          <div className="entete">
            <div className="field"><label htmlFor="supplier">Fournisseur</label><input id="supplier" name="supplier" list="suppliers" required /><datalist id="suppliers">{suppliers.map((x) => <option key={x} value={x} />)}</datalist></div>
            <div className="field"><label htmlFor="supplierRef">N° facture fournisseur</label><input id="supplierRef" name="supplierRef" /></div>
            <div className="field"><label htmlFor="date">Date</label><input id="date" name="date" type="date" defaultValue={auj()} /></div>
            <div className="field"><label htmlFor="dueDate">Échéance</label><input id="dueDate" name="dueDate" type="date" /></div>
            <EnteteInfos tenant={tenant} utilisateur={user.name} />
            <div className="field large"><label htmlFor="note">Remarque</label><input id="note" name="note" /></div>
          </div>
          <LinesEditor dimOpts={dimOptions(tenant.settings, tenant.metier)} products={products} initial={[]} pied={{ tva: true, valider: true, fermer: "/app/achats/factures" }} />
        </form>
      </>
    );
  }
  const supplier = recs[0].supplier;
  const autres = (await db.query.receptions.findMany({ where: and(eq(schema.receptions.tenantId, tenant.id), eq(schema.receptions.supplier, supplier)), orderBy: desc(schema.receptions.number), limit: 100 }))
    .filter((r) => !ids.includes(r.id) && r.lines.some((l) => resteAFacturer(l) > 0));
  const prods = await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenant.id), inArray(schema.products.id, [...new Set(recs.flatMap((r) => r.lines.map((l) => l.productId)))])), columns: { id: true, sku: true } });
  const sku = new Map(prods.map((p) => [p.id, p.sku]));
  return (
    <>
      <h1>Générer une facture fournisseur</h1>
      <CrumbExtra texte="Nouvelle facture fournisseur" />
      <p className="muted" style={{ marginTop: "-.5rem" }}>{supplier} · réception(s) {recs.map((r) => ref("R", r.number)).join(", ")}. Affecte les quantités facturées (toutes, ou ligne par ligne) : la facture n&apos;est créée qu&apos;à la validation.</p>
      {sp.err && <p className="error">{sp.err}</p>}
      {autres.length > 0 && (
        <p className="muted">Autres réceptions de ce fournisseur à facturer : {autres.map((r) => <Link key={r.id} href={`/app/achats/factures/fiche?receptions=${[...ids, r.id].join(",")}`} style={{ marginRight: ".5rem" }}>+ {ref("R", r.number)}</Link>)}</p>
      )}
      {ecrire ? (
        <form action={genererFactureFournisseur} className="card">
          <input type="hidden" name="receptions" value={ids.join(",")} />
          <div className="entete">
            <div className="field"><label htmlFor="supplierRef">N° de facture du fournisseur</label><input id="supplierRef" name="supplierRef" /></div>
            <div className="field"><label htmlFor="date">Date de facture</label><input id="date" name="date" type="date" defaultValue={auj()} /></div>
            <div className="field"><label htmlFor="dueDate">Échéance</label><input id="dueDate" name="dueDate" type="date" /></div>
            <EnteteInfos tenant={tenant} infos={recs[0]?.infos} utilisateur={user.name} />
            <div className="field large"><label htmlFor="note">Remarque</label><input id="note" name="note" /></div>
          </div>
          <AffectationLignes
            nomQte="aff" prixModifiable libelleSource="Reçu" libelleDeja="Déjà facturé" libelleValider="Valider et générer la facture"
            lignes={recs.flatMap((r) => r.lines.map((l, i) => ({ cle: `${r.id}:${i}`, code: sku.get(l.productId) ?? null, designation: `${l.name} · ${ref("R", r.number)}`, source: l.qty, deja: l.facture ?? 0, prixCents: l.unitCostCents })))}
          />
        </form>
      ) : <p className="muted">Lecture seule.</p>}
    </>
  );
}
