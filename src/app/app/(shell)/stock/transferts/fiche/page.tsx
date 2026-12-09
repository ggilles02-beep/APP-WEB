import Link from "next/link";
import { EnteteInfos } from "@/components/EnteteInfos";
import { CrumbExtra } from "@/components/CrumbExtra";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { productsForLines } from "@/lib/achats";
import { dimOptions } from "@/lib/dimfiltre";
import { LinesEditor } from "@/components/LinesEditor";
import { euros } from "@/lib/money";
import { articlesSuivis, numerosEnStock, seriesActives } from "@/lib/series";
import { STATUTS_TR, depotsInfo, refTr, reglagesTransferts, stockParDepot } from "@/lib/transferts";
import { choisirSeriesTransfert, annulerTransfert, creerTransfert, emettreTransfert, facturerTransfert, modifierPrixTransfert, recevoirTransfert } from "../actions";

const dt = (d: Date | null) => (d ? d.toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");

/** Fiche transfert : saisie (émission directe ou demande), puis émission, réception avec écarts, annulation. */
export default async function FicheTransfert({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant, ecrire, user } = await requireRight("gestion");
  const sp = await searchParams;
  const depots = depotsInfo(tenant.settings);
  const nom = (c: string) => { const d = depots.find((x) => x.code === c); return d ? `${d.code} · ${d.name} (${d.etabName})` : c; };
  const t = sp.id ? await db.query.transferts.findFirst({ where: and(eq(schema.transferts.id, sp.id), eq(schema.transferts.tenantId, tenant.id)) }) : undefined;

  if (!t) {
    const products = await productsForLines(tenant.id);
    const initial = sp.article && products.some((p) => p.id === sp.article) ? [{ productId: sp.article, qty: Number(sp.qte) || 1, costCents: products.find((p) => p.id === sp.article)!.costCents }] : [];
    const ouverts = depots.filter((d) => !d.ferme);
    return (
      <>
        <h1>{sp.de ? "Demande de transfert" : "Nouveau transfert"}</h1>
        {sp.err && <p className="error">{sp.err}</p>}
        {ecrire ? (
          <form action={creerTransfert} className="card">
            <div className="entete">
              <div className="field"><label htmlFor="de">Dépôt de départ</label><select id="de" name="de" defaultValue={sp.de ?? ""} required><option value="">— Choisir —</option>{ouverts.map((d) => <option key={d.code} value={d.code}>{nom(d.code)}{d.central ? " · dépôt central" : ""}</option>)}</select></div>
              <div className="field"><label htmlFor="vers">Dépôt d&apos;arrivée</label><select id="vers" name="vers" defaultValue={sp.vers ?? ""} required><option value="">— Choisir —</option>{ouverts.map((d) => <option key={d.code} value={d.code}>{nom(d.code)}{d.central ? " · dépôt central" : ""}</option>)}</select></div>
              <EnteteInfos tenant={tenant} utilisateur={user.name} />
              <div className="field large"><label htmlFor="note">Commentaire</label><input id="note" name="note" placeholder="Ex. : réassort de la vitrine" /></div>
            </div>
            <h3 className="titre-lignes">Articles à transférer</h3>
            <LinesEditor dimOpts={dimOptions(tenant.settings, tenant.metier)} products={products} initial={initial} qtyLabel="Quantité" pied={{ tva: false, enregistrer: false, fermer: "/app/stock/transferts" }} />
            <div className="row" style={{ gap: ".5rem" }}>
              <button className="btn btn-primary" name="mode" value="emettre">Émettre le transfert</button>
              <button className="btn" name="mode" value="demande">Enregistrer comme demande</button>
              <Link className="btn" href="/app/stock/transferts">Annuler</Link>
            </div>
          </form>
        ) : <p className="muted">Lecture seule : ton profil ne permet pas de saisir un transfert.</p>}
      </>
    );
  }

  const st = STATUTS_TR[t.status] ?? STATUTS_TR.demande;
  const stocks = await stockParDepot(tenant.id, tenant.settings, t.lines.map((l) => l.productId));
  const recu = t.status === "recu" || t.status === "ecart";
  const reg = reglagesTransferts(tenant.settings);
  const facture = t.factureNumber ? "FT" + String(t.factureNumber).padStart(5, "0") : "";
  const prixLibres = ecrire && !facture && t.status !== "annule";
  const qteFact = (l: (typeof t.lines)[number]) => (recu ? l.recu ?? l.qty : l.qty);
  const suivis = seriesActives(tenant.settings) ? await articlesSuivis(db, tenant.id, t.lines.map((l) => l.productId)) : new Set<string>();
  const dispo = await numerosEnStock(tenant.id, [...suivis], t.depotFrom);
  const totalHt = t.lines.reduce((a, l) => a + Math.round(qteFact(l) * (l.prixCents ?? 0)), 0);
  return (
    <>
      <div className="row">
        <h1>Transfert {refTr(t.number)}</h1>
        <CrumbExtra texte={`Transfert ${refTr(t.number)}`} />
        <span className="badge" style={{ background: st.bg, color: st.fg }}>{st.label}</span>
        <span className="spacer" />
        <a className="btn" href={`/app/transferts-imprimer?id=${t.id}`} target="_blank">Imprimer le bon</a>
        {facture && <a className="btn" href={`/app/transferts-imprimer?id=${t.id}&doc=facture`} target="_blank">Imprimer la facture {facture}</a>}
        <Link className="btn" href="/app/stock/transferts">Liste des transferts</Link>
      </div>
      {sp.ok && <p className="ok">✅ {sp.ok}</p>}
      {sp.err && <p className="error">{sp.err}</p>}
      <div className="card" style={{ marginBottom: ".6rem" }}>
        <div className="entete-info">
          <div><div className="muted">De</div><b>{nom(t.depotFrom)}</b></div>
          <div><div className="muted">Vers</div><b>{nom(t.depotTo)}</b></div>
          <div><div className="muted">Créé</div>{dt(t.createdAt)}{t.createdBy ? ` par ${t.createdBy}` : ""}</div>
          <div><div className="muted">Émis</div>{t.emisLe ? `${dt(t.emisLe)} par ${t.emisPar ?? ""}` : "—"}</div>
          <div><div className="muted">Reçu</div>{t.recuLe ? `${dt(t.recuLe)} par ${t.recuPar ?? ""}` : "—"}</div>
          {t.note && <div><div className="muted">Commentaire</div>{t.note}</div>}
          <div><div className="muted">Valeur au prix de cession (HT)</div><b>{euros(totalHt)}</b></div>
          {facture && <div><div className="muted">Facture</div><b>{facture}</b> du {dt(t.factureLe)}{t.facturePar ? ` par ${t.facturePar}` : ""}</div>}
        </div>
      </div>
      <form action={t.status === "emis" ? recevoirTransfert : undefined}>
        <input type="hidden" name="id" value={t.id} />
        <div className="grille-scroll">
          <table className="list grille-saisie">
            <thead><tr><th>Code</th><th>Article</th><th>Dimension</th><th className="num">Envoyé</th><th className="num">Reçu</th><th className="num">Écart</th><th className="num">PU cession HT</th><th className="num">Montant HT</th><th className="num">Stock {t.depotFrom}</th><th className="num">Stock {t.depotTo}</th></tr></thead>
            <tbody>
              {t.lines.map((l, i) => {
                const e = recu ? Math.round(((l.recu ?? l.qty) - l.qty) * 1000) / 1000 : 0;
                const s = stocks.get(l.productId);
                return (
                  <tr key={i}>
                    <td>{l.sku ?? ""}</td>
                    <td><Link href={`/app/stock/article?id=${l.productId}`}>{l.name}</Link></td>
                    <td>{l.dimension}</td>
                    <td className="num">{l.qty.toLocaleString("fr-FR")}</td>
                    <td className="num">{t.status === "emis" && ecrire ? <input name="recu" aria-label={`Reçu ${l.name}`} inputMode="decimal" defaultValue={String(l.qty).replace(".", ",")} style={{ width: 80, textAlign: "right" }} /> : recu ? (l.recu ?? l.qty).toLocaleString("fr-FR") : "—"}</td>
                    <td className="num" style={{ color: e ? "#dc2626" : undefined, fontWeight: e ? 700 : undefined }}>{recu ? (e > 0 ? "+" : "") + e.toLocaleString("fr-FR") : ""}</td>
                    <td className="num">{prixLibres ? <input form="f-prix" name="prix" aria-label={`Prix de cession ${l.name}`} inputMode="decimal" defaultValue={((l.prixCents ?? 0) / 100).toFixed(2).replace(".", ",")} style={{ width: 90, textAlign: "right" }} /> : euros(l.prixCents ?? 0)}</td>
                    <td className="num">{euros(Math.round(qteFact(l) * (l.prixCents ?? 0)))}</td>
                    <td className="num">{s?.get(t.depotFrom)?.toLocaleString("fr-FR") ?? 0}</td>
                    <td className="num">{s?.get(t.depotTo)?.toLocaleString("fr-FR") ?? 0}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {t.status === "emis" && ecrire && (
          <>
            <p className="muted">Contrôle les quantités reçues : un écart (casse, manquant) corrige le stock avec le motif « Écart de transfert ».</p>
            <button className="btn btn-primary">Valider la réception</button>
          </>
        )}
      </form>
      {suivis.size > 0 && (
        <form action={choisirSeriesTransfert} className="card" style={{ marginTop: "1rem" }}>
          <input type="hidden" name="id" value={t.id} />
          <h3 style={{ marginTop: 0 }}>Numéros de série</h3>
          <div className="series-grille">
            {t.lines.filter((l) => suivis.has(l.productId)).map((l) => {
              const choisis = l.series ?? [];
              const liste = [...new Set([...choisis, ...dispo.filter((x) => x.productId === l.productId).map((x) => x.numero)])];
              const modifiable = ecrire && (t.status === "demande" || t.status === "emis");
              return (
                <div key={l.productId}>
                  <b>{l.name}</b> <span className="muted">({choisis.length} / {l.qty})</span>
                  {modifiable ? (
                    <div className="series-choix">{liste.map((n) => <label key={n} className="chk"><input type="checkbox" name={`s_${l.productId}`} value={n} defaultChecked={choisis.includes(n)} /><span>{n}</span></label>)}{!liste.length && <span className="muted">Aucun numéro en stock dans le dépôt de départ.</span>}</div>
                  ) : <div className="series-deja">{choisis.join(" · ") || "—"}</div>}
                </div>
              );
            })}
          </div>
          {ecrire && (t.status === "demande" || t.status === "emis") && <button className="btn" style={{ marginTop: ".6rem" }}>Enregistrer les numéros de série</button>}
        </form>
      )}
      {prixLibres && <form id="f-prix" action={modifierPrixTransfert} style={{ marginTop: ".6rem" }}><input type="hidden" name="id" value={t.id} /><button className="btn">Enregistrer les prix de cession</button></form>}
      {ecrire && reg.facturation && recu && !facture && (
        <form action={facturerTransfert} style={{ marginTop: ".6rem" }}><input type="hidden" name="id" value={t.id} /><button className="btn btn-primary">Facturer le transfert ({euros(totalHt)} HT)</button></form>
      )}
      {ecrire && !reg.facturation && recu && <p className="muted" style={{ marginTop: ".6rem" }}>La facturation des transferts se met en route dans <Link href="/app/stock/transferts/prix">Prix et facturation des transferts</Link>.</p>}
      {ecrire && (t.status === "demande" || t.status === "emis") && (
        <div className="row" style={{ gap: ".5rem", marginTop: ".8rem" }}>
          {t.status === "demande" && <form action={emettreTransfert}><input type="hidden" name="id" value={t.id} /><button className="btn btn-primary">Émettre le transfert</button></form>}
          <form action={annulerTransfert}><input type="hidden" name="id" value={t.id} /><button className="btn btn-danger">{t.status === "emis" ? "Annuler (remettre en stock au départ)" : "Annuler la demande"}</button></form>
        </div>
      )}
    </>
  );
}
