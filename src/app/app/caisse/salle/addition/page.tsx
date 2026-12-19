import { FUSEAU } from "@/lib/fuseau";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { euros } from "@/lib/money";
import { PrintButton } from "./PrintButton";
import { currentPoste } from "@/lib/poste";
import { caissesFor } from "@/lib/metiers";
import { lignesNettes, tvaParTaux, type PartLine } from "@/lib/addition-parts";
import { baseTicket, lirePlan } from "@/lib/addition-serveur";

const q = (n: number) => String(n).replace(".", ",");

/** Note (addition) d'une table, ou d'une part : à présenter au client avant l'encaissement. Ce n'est pas un ticket de vente (hors chaîne NF525). */
export default async function Addition({ searchParams }: { searchParams: Promise<{ table?: string; part?: string; parts?: string }> }) {
  const { tenant } = await requireUser();
  const sp = await searchParams;
  const code = sp.table ?? "";
  const t = await db.query.tableTickets.findFirst({ where: and(eq(schema.tableTickets.tenantId, tenant.id), eq(schema.tableTickets.tableCode, code)) });
  const ids = [...new Set((t?.lines ?? []).map((l) => l.productId))];
  const prods = ids.length ? await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenant.id), inArray(schema.products.id, ids)) }) : [];
  const P = new Map(prods.map((p) => [p.id, { name: p.name, priceCents: p.priceCents, vatRate: p.vatRate }]));
  const net = t ? lignesNettes(t.lines, P, t.discountCents) : [];
  const plan = t && lirePlan(t)?.base === baseTicket(t) ? lirePlan(t) : null;
  const poste = await currentPoste(tenant.settings);
  const cs = caissesFor(tenant.settings);
  const caisse = cs.find((c) => c.code === poste?.caisseCode) ?? cs[0];
  const canPrint = !caisse || (caisse.prefs.printEnabled && caisse.prefs.printAddition);
  const date = new Date().toLocaleString("fr-FR", { timeZone: FUSEAU });

  // Une note par part (ou toutes), sinon la note complète de la table.
  const notes: { titre: string; lines: PartLine[]; total: number; regle?: number }[] = [];
  const unite = (ls: PartLine[]) => ls.map((l) => ({ ...l }));
  if (plan && sp.parts) plan.parts.forEach((p, k) => notes.push({ titre: `Part ${k + 1} sur ${plan.parts.length}`, lines: unite(p.lines), total: p.amountCents, regle: p.saleNumber }));
  else if (plan && sp.part !== undefined && plan.parts[Number(sp.part)]) { const k = Number(sp.part); const p = plan.parts[k]; notes.push({ titre: `Part ${k + 1} sur ${plan.parts.length}`, lines: unite(p.lines), total: p.amountCents, regle: p.saleNumber }); }
  else notes.push({ titre: "", lines: net, total: net.reduce((s, l) => s + l.totalCents, 0) });

  return (
    <div className="ticket-page">
      {notes.map((n, i) => (
        <div className="ticket" key={i} style={i ? { pageBreakBefore: "always" } : undefined}>
          <div className="c"><b>{tenant.name}</b><br />Table {code}{t?.covers ? ` · ${t.covers} couvert(s)` : ""}<br />{date}{n.titre ? <><br /><b>{n.titre}</b></> : null}</div>
          <hr />
          <table><tbody>
            {n.lines.map((l, j) => (
              <tr key={j}><td>{q(l.qty)} × {l.name}{l.opts ? <><br /><small>{l.opts}</small></> : null}{l.note ? <><br /><small>{l.note}</small></> : null}</td><td className="r">{euros(l.totalCents)}</td></tr>
            ))}
          </tbody></table>
          {!n.titre && !!t?.discountCents && <p className="c"><small>Remise de {euros(t.discountCents)} comprise dans les montants.</small></p>}
          <hr />
          <div className="row"><b>TOTAL TTC</b><span className="spacer" /><b>{euros(n.total)}</b></div>
          <table><tbody>
            {tvaParTaux(n.lines).map((v) => <tr key={v.rate}><td><small>TVA {(v.rate / 100).toFixed(2).replace(".", ",")} % : HT {euros(v.ht)}</small></td><td className="r"><small>{euros(v.tva)}</small></td></tr>)}
          </tbody></table>
          {!n.titre && t?.covers ? <p className="c"><small>Soit {euros(Math.round(n.total / t.covers))} par couvert</small></p> : null}
          {n.regle ? <p className="c"><small>Part réglée : ticket N° {n.regle}</small></p> : null}
          <p className="c"><small><b>Note, ne vaut pas ticket de caisse.</b> Le ticket est remis à l&apos;encaissement.</small></p>
        </div>
      ))}
      {canPrint ? <PrintButton /> : <p className="c muted no-print">Impression de la note désactivée sur cette caisse (Paramètres &gt; Caisses &gt; Préférences).</p>}
    </div>
  );
}
