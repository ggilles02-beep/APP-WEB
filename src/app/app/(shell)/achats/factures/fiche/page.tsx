import { FUSEAU } from "@/lib/fuseau";
import { TiersPlus } from "@/components/TiersPlus";
import { taxesNature } from "@/lib/taxes-pieces";
import Link from "next/link";
import { conditionsAchat } from "@/lib/conditions-serveur";
import { EnteteInfos } from "@/components/EnteteInfos";
import { CrumbExtra } from "@/components/CrumbExtra";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { ref } from "@/lib/achats";
import { euros } from "@/lib/money";
import { AffectationLignes } from "@/components/AffectationLignes";
import { STATUTS_FF, TYPES_FF, estTypeFf, libelleStatutFf, refPieceFf, resteAFacturer, signeFf } from "@/lib/factures-fournisseurs";
import { creerFactureDirecte, genererFactureFournisseur, traiterFactureFournisseur } from "../actions";
import { LinesEditor } from "@/components/LinesEditor";
import { productsForLines, knownSuppliers } from "@/lib/achats";
import { dimOptions } from "@/lib/dimfiltre";
import { RepriseSource } from "@/components/RepriseSource";
import { sourceAchat } from "@/lib/achats-copie";
import { avoirsDeja, restesApres } from "@/lib/avoirs-reste";

const auj = () => new Date().toLocaleDateString("fr-CA", { timeZone: FUSEAU });

/** Facture fournisseur : génération depuis une ou plusieurs réceptions (affectation des quantités), puis consultation. */
export default async function FicheFactureFournisseur({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant, ecrire, user } = await requireRight("gestion");
  const sp = await searchParams;
  const ff = sp.id ? await db.query.facturesFournisseurs.findFirst({ where: and(eq(schema.facturesFournisseurs.id, sp.id), eq(schema.facturesFournisseurs.tenantId, tenant.id)) }) : undefined;
  // Modification (GYL 11 déc.) : facture ou avoir financier saisi à la ligne et pas encore payé.
  if (ff && sp.modifier && ecrire && ff.status === "a_payer" && ff.type !== "avoir_stock" && ff.lines.every((l) => !l.receptionId)) {
    const [products, suppliers] = await Promise.all([productsForLines(tenant.id), knownSuppliers(tenant.id)]);
    const nat = ff.type === "avoir" ? "avoir" : "facture";
    return (
      <>
        <h1>Modifier {nat === "facture" ? "la facture" : "l'avoir"} {refPieceFf(ff.type, ff.number)}</h1>
        <CrumbExtra texte={`Modifier ${refPieceFf(ff.type, ff.number)}`} />
        {sp.err && <p className="error">{sp.err}</p>}
        <form action={creerFactureDirecte} className="card">
          <input type="hidden" name="id" value={ff.id} />
          <input type="hidden" name="type" value={nat} />
          <div className="entete">
            <div className="field"><label htmlFor="supplier">Fournisseur</label><input id="supplier" name="supplier" list="suppliers" required defaultValue={ff.supplier} /><datalist id="suppliers">{suppliers.map((x) => <option key={x} value={x} />)}</datalist><TiersPlus kind="fournisseur" cible="supplier" /></div>
            <div className="field"><label htmlFor="supplierRef">{nat === "facture" ? "N° facture fournisseur" : "N° avoir fournisseur"}</label><input id="supplierRef" name="supplierRef" defaultValue={ff.supplierRef ?? ""} /></div>
            <div className="field"><label htmlFor="date">Date</label><input id="date" name="date" type="date" defaultValue={ff.date} /></div>
            <div className="field"><label htmlFor="dueDate">Échéance</label><input id="dueDate" name="dueDate" type="date" defaultValue={ff.dueDate ?? ""} /></div>
            <EnteteInfos tenant={tenant} numero={refPieceFf(ff.type, ff.number)} infos={ff.infos} utilisateur={user.name} />
            <div className="field large"><label htmlFor="note">Remarque</label><input id="note" name="note" defaultValue={ff.note ?? ""} /></div>
          </div>
          <LinesEditor conditions={await conditionsAchat(tenant.id, tenant.settings)} dimOpts={dimOptions(tenant.settings, tenant.metier)} products={products}
            initial={ff.lines.map((l) => ({ productId: l.productId, qty: l.qty, costCents: l.unitCostCents, ecoCents: l.ecoCents }))}
            pied={{ zones: taxesNature(tenant.settings.company, nat === "facture" ? "achat_facture" : "achat_avoir"), remise: true, port: true, acompte: true, tva: true, valider: true, initial: ff.pied, tauxTva: tenant.settings.vatRates, fermer: "/app/achats/modification" }} />
        </form>
      </>
    );
  }
  if (ff) {
    const st0 = STATUTS_FF[ff.status] ?? STATUTS_FF.a_payer;
    const lib = libelleStatutFf(ff.type, ff.status);
    const st = lib ? { ...st0, label: lib } : st0;
    const T = TYPES_FF[ff.type as "facture"] ?? TYPES_FF.facture;
    const r = refPieceFf(ff.type, ff.number);
    const sg = signeFf(ff.type);
    const pied = ff.pied ?? {};
    const recs = ff.sourceIds.length ? await db.query.receptions.findMany({ where: inArray(schema.receptions.id, ff.sourceIds), columns: { id: true, number: true } }) : [];
    const nRec = new Map(recs.map((r) => [r.id, r.number]));
    return (
      <>
        <div className="row">
          <h1>{T.label} {r}</h1>
          <CrumbExtra texte={`${T.court} ${r}`} />
          <span className="badge" style={{ background: st.bg, color: st.color }}>{st.label}</span>
          <span className="spacer" />
          {ecrire && ff.type === "retour" && ff.status === "a_payer" && (
            <>
              <Link className="btn" href={`/app/achats/saisie?type=avoir_stock&depuis=${ff.id}`}>Avoir sur stock…</Link>
              <Link className="btn" href={`/app/achats/saisie?type=avoir&depuis=${ff.id}`}>Avoir financier…</Link>
            </>
          )}
          {ecrire && ff.type === "facture" && ff.status !== "annulee" && (
            <>
              <Link className="btn" href={`/app/achats/saisie?type=avoir_stock&depuis=${ff.id}`}>Avoir sur stock…</Link>
              <Link className="btn" href={`/app/achats/saisie?type=avoir&depuis=${ff.id}`}>Avoir financier…</Link>
            </>
          )}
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
            {(pied.remisePct || pied.portCents || pied.acompteCents) ? <div><div className="muted">Pied</div>{[pied.remisePct ? `remise ${pied.remisePct} %` : "", pied.portCents ? `port ${euros(pied.portCents)} HT` : "", pied.acompteCents ? `acompte ${euros(pied.acompteCents)}` : ""].filter(Boolean).join(" · ")}</div> : null}
            <div><div className="muted">Total</div><b>{euros(sg * ff.totalHtCents)} HT · {euros(sg * ff.totalTtcCents)} TTC</b></div>
          </div>
        </div>
        <table className="list">
          <thead><tr><th>Réception</th><th>Article</th><th className="num">Quantité</th><th className="num">PU HT</th><th className="num">TVA</th><th className="num">Montant HT</th></tr></thead>
          <tbody>{ff.lines.map((l, i) => <tr key={i}><td>{nRec.has(l.receptionId) ? ref("R", nRec.get(l.receptionId)!) : ""}</td><td>{l.name}</td><td className="num">{l.qty.toLocaleString("fr-FR")}</td><td className="num">{euros(l.unitCostCents)}</td><td className="num">{(l.vatRate / 100).toLocaleString("fr-FR")} %</td><td className="num">{euros(Math.round(l.qty * l.unitCostCents))}</td></tr>)}</tbody>
        </table>
        {ecrire && ff.status === "a_payer" && (
          <div className="row" style={{ gap: ".5rem", marginTop: "1rem" }}>
            {ff.type !== "retour" && <form action={traiterFactureFournisseur}><input type="hidden" name="id" value={ff.id} /><input type="hidden" name="op" value="payee" /><button className="btn btn-primary">{ff.type === "facture" ? "Marquer payée" : "Marquer soldé (remboursé ou imputé)"}</button></form>}
            <form action={traiterFactureFournisseur}><input type="hidden" name="id" value={ff.id} /><input type="hidden" name="op" value="annuler" /><button className="btn btn-danger">{ff.type === "facture" ? "Annuler la facture" : ff.type === "retour" ? "Annuler le retour" : "Annuler l'avoir"}</button></form>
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
    const nature = estTypeFf(sp.nature) ? sp.nature : "facture";
    const [products, suppliers] = await Promise.all([productsForLines(tenant.id), knownSuppliers(tenant.id)]);
    // Avoir fait depuis une facture : fournisseur et lignes repris, à corriger (quantités rendues ou montant à créditer).
    const src = nature !== "facture" && sp.depuis ? await db.query.facturesFournisseurs.findFirst({ where: and(eq(schema.facturesFournisseurs.id, sp.depuis), eq(schema.facturesFournisseurs.tenantId, tenant.id)) }) : undefined;
    // Avoir sur stock depuis une réception (marchandise rendue) : lignes reçues reprises (GYL 11 déc.).
    const [ct, ci] = (sp.copie ?? "").split(":");
    const copie = !sp.depuis && ct && ci ? await sourceAchat(tenant.id, ct, ci) : null;
    const srcRec = (nature === "avoir_stock" || nature === "retour") && sp.depuis && !src ? await db.query.receptions.findFirst({ where: and(eq(schema.receptions.id, sp.depuis), eq(schema.receptions.tenantId, tenant.id)) }) : undefined;
    // « Reprendre les lignes » : factures (avoirs), réceptions (facture, avoir sur stock).
    // GYL 11 déc. 21 h 53 : quantités déjà reprises par les avoirs de même nature (par pièce d'origine et article).
    // Une pièce entièrement reprise n'est plus proposée ; une reprise partielle ne propose que le reste.
    const deja = nature !== "facture" ? await avoirsDeja(tenant.id, nature) : new Map();
    const restes = <L extends { productId: string; qty: number }>(sid: string, lines: L[]) => restesApres(deja, sid, lines);
    const facturesSrc0 = nature !== "facture" ? await db.query.facturesFournisseurs.findMany({ where: and(eq(schema.facturesFournisseurs.tenantId, tenant.id), inArray(schema.facturesFournisseurs.type, nature === "avoir" || nature === "avoir_stock" ? ["facture", "retour"] : ["facture"]), inArray(schema.facturesFournisseurs.status, ["a_payer", "payee"])), orderBy: desc(schema.facturesFournisseurs.number), limit: 200 }) : [];
    const facturesSrc = facturesSrc0.filter((x) => x.id === src?.id || (restes(x.id, x.lines).length && (x.type !== "retour" || x.status === "a_payer")));
    const recsSrc = nature !== "avoir" ? (await db.query.receptions.findMany({ where: eq(schema.receptions.tenantId, tenant.id), orderBy: desc(schema.receptions.number), limit: 200 })).filter((r) => nature === "facture" ? r.lines.some((l) => resteAFacturer(l) > 0) : r.id === srcRec?.id || restes(r.id, r.lines).length > 0) : [];
    const reprise = (
      <RepriseSource
        label={nature === "facture" ? "Depuis une réception" : nature === "avoir" ? "Depuis une facture ou un retour" : nature === "avoir_stock" ? "Depuis une facture, un retour ou une réception" : "Depuis une facture ou une réception"}
        nom={nature === "facture" ? "receptions" : "depuis"} valeur={src?.id ?? srcRec?.id} caches={{ type: nature, ...(nature !== "facture" ? { nature } : {}) }}
        groupes={[
          { titre: "Retours fournisseur", options: facturesSrc.filter((x) => x.type === "retour").map((x) => ({ value: x.id, label: `${refPieceFf(x.type, x.number)} · ${x.supplier}` })) },
          { titre: "Factures fournisseur", options: facturesSrc.filter((x) => x.type !== "retour").map((x) => ({ value: x.id, label: `${refPieceFf(x.type, x.number)} · ${x.supplier}${x.supplierRef ? ` · ${x.supplierRef}` : ""}` })) },
          { titre: "Réceptions", options: recsSrc.map((r) => ({ value: r.id, label: `${ref("R", r.number)} · ${r.supplier}${r.deliveryNote ? ` · BL ${r.deliveryNote}` : ""}` })) },
        ]}
      />
    );
    const libre = nature === "facture" ? "Nouvelle facture fournisseur" : `Nouvel ${TYPES_FF[nature].label.toLowerCase()}`;
    return (
      <>
        <h1>{libre}</h1>
        {reprise}
        {src && <CrumbExtra texte={`${TYPES_FF[nature].court} sur ${refPieceFf(src.type, src.number)}`} />}
        {sp.err && <p className="error">{sp.err}</p>}
        <form action={creerFactureDirecte} className="card">
          <input type="hidden" name="type" value={nature} />
          <input type="hidden" name="depuis" value={src?.id ?? srcRec?.id ?? ""} />
          <div className="entete">
            <div className="field"><label htmlFor="supplier">Fournisseur</label><input id="supplier" name="supplier" list="suppliers" required defaultValue={src?.supplier ?? srcRec?.supplier ?? copie?.supplier} /><datalist id="suppliers">{suppliers.map((x) => <option key={x} value={x} />)}</datalist><TiersPlus kind="fournisseur" cible="supplier" /></div>
            <div className="field"><label htmlFor="supplierRef">{nature === "facture" ? "N° facture fournisseur" : nature === "retour" ? "N° du bon de retour" : "N° avoir fournisseur"}</label><input id="supplierRef" name="supplierRef" /></div>
            <div className="field"><label htmlFor="date">Date</label><input id="date" name="date" type="date" defaultValue={auj()} /></div>
            <div className="field"><label htmlFor="dueDate">Échéance</label><input id="dueDate" name="dueDate" type="date" /></div>
            <EnteteInfos tenant={tenant} infos={src?.infos ?? srcRec?.infos} utilisateur={user.name} />
            <div className="field large"><label htmlFor="note">Remarque</label><input id="note" name="note" defaultValue={src ? `Sur facture ${refPieceFf(src.type, src.number)}${src.supplierRef ? ` (${src.supplierRef})` : ""}` : srcRec ? `Sur réception ${ref("R", srcRec.number)}${srcRec.deliveryNote ? ` (BL ${srcRec.deliveryNote})` : ""}` : copie ? `Copie de ${copie.label}` : ""} /></div>
          </div>
          {nature === "retour" && <p className="muted" style={{ margin: "0 0 .3rem", fontSize: ".82rem" }}>Retour fournisseur : la marchandise rendue sort du stock à la validation. L&apos;avoir (sur stock ou financier) se fait ensuite depuis ce retour.</p>}
          {nature === "avoir_stock" && <p className="muted" style={{ margin: "0 0 .3rem", fontSize: ".82rem" }}>Avoir sur stock : la marchandise rendue au fournisseur sort du stock à la validation.</p>}
          {nature === "avoir" && <p className="muted" style={{ margin: "0 0 .3rem", fontSize: ".82rem" }}>Avoir financier : remise ou correction de prix, sans mouvement de stock.</p>}
          <LinesEditor conditions={await conditionsAchat(tenant.id, tenant.settings)} dimOpts={dimOptions(tenant.settings, tenant.metier)} products={products} qtyLabel={nature === "avoir_stock" || nature === "retour" ? "Rendu" : "Quantité"}
            initial={copie ? copie.lines.map((l) => ({ productId: l.productId, qty: l.qty, costCents: l.unitCostCents, ecoCents: l.ecoCents })) : src ? restes(src.id, src.lines).map((l) => ({ productId: l.productId, qty: l.qty, costCents: l.unitCostCents, ecoCents: l.ecoCents })) : (srcRec ? restes(srcRec.id, srcRec.lines) : []).map((l) => ({ productId: l.productId, qty: l.qty, costCents: l.unitCostCents ?? null, ecoCents: l.ecoCents }))}
            pied={{ zones: taxesNature(tenant.settings.company, nature === "facture" ? "achat_facture" : "achat_avoir"), remise: true, port: true, acompte: true, tva: true, valider: true, tauxTva: tenant.settings.vatRates, fermer: "/app/achats/factures" }} />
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
      <RepriseSource label="Depuis une réception" nom="receptions" valeur={ids.join(",")} caches={{ type: "facture" }}
        groupes={[{ titre: "Réceptions", options: [...recs.map((r) => ({ value: ids.join(","), label: `${recs.map((x) => ref("R", x.number)).join(" + ")} · ${supplier}` })).slice(0, 1), ...(await db.query.receptions.findMany({ where: eq(schema.receptions.tenantId, tenant.id), orderBy: desc(schema.receptions.number), limit: 200 })).filter((r) => !ids.includes(r.id) && r.lines.some((l) => resteAFacturer(l) > 0)).map((r) => ({ value: r.id, label: `${ref("R", r.number)} · ${r.supplier}` }))] }]} />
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
