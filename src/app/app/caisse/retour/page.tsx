import { FUSEAU } from "@/lib/fuseau";
import Link from "next/link";
import { and, asc, eq, isNotNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { caissesFor, optionsCaisse } from "@/lib/metiers";
import { currentPoste } from "@/lib/poste";
import { euros } from "@/lib/money";
import { listerRetours, ticketRetournable } from "@/lib/retours";
import { rendreArticles } from "./actions";

type SP = { ticket?: string; ok?: string; err?: string };

/** Retour client en caisse : avec contrôle (ticket scanné ou tapé, quantités déjà rendues déduites) ou sans contrôle (droit du vendeur, journalisé). Remboursement par bon d'avoir. */
export default async function RetourCaisse({ searchParams }: { searchParams: Promise<SP> }) {
  const { tenant, d } = await requireUser();
  const sp = await searchParams;
  const poste = await currentPoste(tenant.settings);
  const caisse = caissesFor(tenant.settings).find((c) => c.code === poste?.caisseCode && !c.unavailable) ?? caissesFor(tenant.settings).find((c) => !c.unavailable);
  const O = optionsCaisse(caisse);
  const libre = O.retours.mode === "libre";
  const t0 = !libre && sp.ticket ? await ticketRetournable(tenant.id, sp.ticket) : null;
  const t = t0 && "sale" in t0 && t0.sale ? t0 : null;
  const erreurTicket = t0 && "erreur" in t0 ? t0.erreur : "";
  const articles = libre ? await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenant.id), eq(schema.products.active, true), isNotNull(schema.products.stock)), orderBy: asc(schema.products.name), columns: { id: true, name: true, sku: true }, limit: 500 }) : [];
  const derniers = await listerRetours(tenant.id, 10);
  return (
    <main className="page" style={{ maxWidth: 820, margin: "0 auto", padding: "1rem" }}>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <h1 style={{ margin: 0 }}>Retour client</h1>
        <Link className="btn" href="/app/caisse">Retour à la caisse</Link>
      </div>
      {sp.ok && <p className="ok">✅ {sp.ok}</p>}
      {sp.err && <p className="error">{sp.err}</p>}
      {libre && !d.action("retourSansControle") && <p className="error">Cette caisse accepte les retours sans contrôle, mais ton profil n&apos;en a pas le droit.</p>}
      {!libre && (
        <form className="card row filtres" method="get" style={{ alignItems: "flex-end" }}>
          <div className="field"><label htmlFor="rt-ticket">N° du ticket (ou code-barres scanné)</label><input id="rt-ticket" name="ticket" defaultValue={sp.ticket ?? ""} autoFocus inputMode="numeric" /></div>
          <button className="btn btn-primary">Chercher le ticket</button>
        </form>
      )}
      {erreurTicket && <p className="error">{erreurTicket}</p>}
      {t && (
        <form action={rendreArticles} className="card">
          <input type="hidden" name="ticket" value={sp.ticket ?? ""} />
          <p style={{ marginTop: 0 }}><b>Ticket N° {t.sale.number}</b> du {t.sale.createdAt.toLocaleDateString("fr-FR", { timeZone: FUSEAU })}, {euros(t.sale.totalCents)}</p>
          <table>
            <thead><tr><th>Article</th><th className="num">Vendu</th><th className="num">Déjà rendu</th><th className="num">Prix</th><th className="num">À rendre</th></tr></thead>
            <tbody>
              {t.lignes.map((l) => (
                <tr key={l.id}>
                  <td>{l.label}<input type="hidden" name="ligne" value={l.id} /></td>
                  <td className="num">{l.vendu}</td><td className="num">{l.rendu}</td><td className="num">{euros(l.unitCents)}</td>
                  <td className="num"><input name={`qty_${l.id}`} inputMode="decimal" disabled={l.reste <= 0} placeholder={l.reste > 0 ? `max ${l.reste}` : "—"} aria-label={`Quantité à rendre ${l.label}`} style={{ width: 80, textAlign: "right" }} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="row filtres" style={{ alignItems: "flex-end", marginTop: ".6rem" }}>
            <div className="field"><label htmlFor="rt-rb">Remboursement</label><select id="rt-rb" name="remboursement" defaultValue="bon"><option value="bon">Bon d&apos;avoir</option>{(d.gerant || d.action("retourEspeces")) && <option value="especes">Espèces</option>}</select></div>
            <div className="field"><label htmlFor="rt-motif">Motif</label><input id="rt-motif" name="motif" /></div>
            <button className="btn btn-primary">Enregistrer le retour</button>
          </div>
        </form>
      )}
      {libre && d.action("retourSansControle") && (
        <form action={rendreArticles} className="card">
          <p style={{ marginTop: 0 }}>Retour sans contrôle du ticket : il est journalisé avec ton nom.</p>
          <table>
            <thead><tr><th>Article</th><th className="num">Quantité</th></tr></thead>
            <tbody>
              {[0, 1, 2, 3, 4].map((i) => (
                <tr key={i}>
                  <td><select name="article" aria-label={`Article ${i + 1}`} defaultValue=""><option value="">—</option>{articles.map((a) => <option key={a.id} value={a.id}>{a.sku ? `${a.sku} · ` : ""}{a.name}</option>)}</select></td>
                  <td className="num"><input name="qte" inputMode="decimal" aria-label={`Quantité ${i + 1}`} style={{ width: 80, textAlign: "right" }} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="row filtres" style={{ alignItems: "flex-end", marginTop: ".6rem" }}>
            <div className="field"><label htmlFor="rt-rb2">Remboursement</label><select id="rt-rb2" name="remboursement" defaultValue="bon"><option value="bon">Bon d&apos;avoir</option>{(d.gerant || d.action("retourEspeces")) && <option value="especes">Espèces</option>}</select></div>
            <div className="field"><label htmlFor="rt-motif2">Motif</label><input id="rt-motif2" name="motif" /></div>
            <button className="btn btn-primary">Enregistrer le retour</button>
          </div>
        </form>
      )}
      {derniers.length > 0 && (
        <div className="card">
          <b>Derniers retours</b>
          <table>
            <thead><tr><th>N°</th><th>Date</th><th>Ticket</th><th>Mode</th><th className="num">Montant</th><th>Remboursement</th><th>Par</th></tr></thead>
            <tbody>{derniers.map((r) => <tr key={r.id}><td>RC{String(r.number).padStart(5, "0")}</td><td>{r.createdAt.toLocaleString("fr-FR", { timeZone: FUSEAU, dateStyle: "short", timeStyle: "short" })}</td><td>{r.saleNumber ?? "—"}</td><td>{r.mode === "libre" ? "sans contrôle" : "avec contrôle"}</td><td className="num">{euros(r.totalCents)}</td><td>{r.remboursement === "especes" ? "Espèces" : r.bonCode}</td><td>{r.userName}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </main>
  );
}
