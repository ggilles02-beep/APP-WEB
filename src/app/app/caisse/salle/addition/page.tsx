import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { euros } from "@/lib/money";
import { PrintButton } from "./PrintButton";
import { currentPoste } from "@/lib/poste";
import { caissesFor } from "@/lib/metiers";

/** Addition (note provisoire) d'une table : à présenter au client avant l'encaissement. */
export default async function Addition({ searchParams }: { searchParams: Promise<{ table?: string }> }) {
  const { tenant } = await requireUser();
  const code = (await searchParams).table ?? "";
  const t = await db.query.tableTickets.findFirst({ where: and(eq(schema.tableTickets.tenantId, tenant.id), eq(schema.tableTickets.tableCode, code)) });
  const ids = [...new Set((t?.lines ?? []).map((l) => l.productId))];
  const prods = ids.length ? await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenant.id), inArray(schema.products.id, ids)) }) : [];
  const P = new Map(prods.map((p) => [p.id, p]));
  const lines = (t?.lines ?? []).map((l) => { const p = P.get(l.productId); return { name: p?.name ?? "Article", q: l.quantity, amount: Math.round((p?.priceCents ?? 0) * l.quantity) - l.discountCents, note: l.note }; });
  const poste = await currentPoste(tenant.settings);
  const cs = caissesFor(tenant.settings);
  const caisse = cs.find((c) => c.code === poste?.caisseCode) ?? cs[0];
  const canPrint = !caisse || (caisse.prefs.printEnabled && caisse.prefs.printAddition);
  const total = Math.max(0, lines.reduce((s, l) => s + l.amount, 0) - (t?.discountCents ?? 0));
  return (
    <div className="ticket-page">
      <div className="ticket">
        <div className="c"><b>{tenant.name}</b><br />Table {code}{t?.covers ? ` · ${t.covers} couvert(s)` : ""}<br />{new Date().toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}</div>
        <hr />
        <table><tbody>
          {lines.map((l, i) => <tr key={i}><td>{l.q} × {l.name}{l.note ? <><br /><small>{l.note}</small></> : null}</td><td className="r">{euros(l.amount)}</td></tr>)}
          {!!t?.discountCents && <tr><td>Remise</td><td className="r">-{euros(t.discountCents)}</td></tr>}
        </tbody></table>
        <hr />
        <div className="row"><b>TOTAL TTC</b><span className="spacer" /><b>{euros(total)}</b></div>
        {t?.covers ? <p className="c"><small>Soit {euros(Math.round(total / t.covers))} par couvert</small></p> : null}
        <p className="c"><small>Addition provisoire, ne vaut pas ticket de caisse.</small></p>
      </div>
      {canPrint ? <PrintButton /> : <p className="c muted no-print">Impression de la note désactivée sur cette caisse (Paramètres &gt; Caisses &gt; Préférences).</p>}
    </div>
  );
}
