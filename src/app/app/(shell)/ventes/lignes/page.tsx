import { ZoneAjustee } from "@/components/ZoneAjustee";
import Link from "next/link";
import { and, desc, eq, ilike, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { euros } from "@/lib/money";
import { formatVat } from "@/lib/metiers";
import { readFilters } from "@/lib/encaissements";
import { betweenDays } from "@/lib/periode";
import { PeriodFilter } from "@/components/PeriodFilter";
import { ChoixEtablissements } from "@/components/ChoixEtablissements";
import { perimetreVentes, ticketsDuPerimetre } from "@/lib/ventes-perimetre";

export default async function LignesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant, d } = await requireUser();
  const sp = await searchParams;
  const f = readFilters(sp);
  const q = (sp.q ?? "").trim();
  const s = schema.sales;
  const l = schema.saleLines;
  const conds = [eq(s.tenantId, tenant.id), betweenDays(s.createdAt, f.from, f.to)];
  if (q) conds.push(ilike(l.label, `%${q}%`));
  // Établissements choisis (GYL 10 déc. : un, plusieurs ou tous).
  const per = await perimetreVentes(tenant.settings, d, sp.etab);
  const ids = await ticketsDuPerimetre(tenant.id, tenant.settings, per, f.from, f.to);
  if (ids) conds.push(ids.length ? inArray(s.id, ids) : eq(s.id, "00000000-0000-0000-0000-000000000000"));

  const rows = await db
    .select({
      id: l.id, saleId: s.id, number: s.number, createdAt: s.createdAt, label: l.label, qty: l.quantity,
      unit: l.unitPriceCents, vat: l.vatRate, discount: l.discountCents, total: l.totalCents, note: l.note,
      seller: schema.users.name, cancels: s.cancelsSaleId,
    })
    .from(l)
    .innerJoin(s, eq(s.id, l.saleId))
    .leftJoin(schema.users, eq(schema.users.id, s.userId))
    .where(and(...conds))
    .orderBy(desc(s.number))
    .limit(500);
  const total = rows.reduce((a, r) => a + r.total, 0);
  const qty = rows.reduce((a, r) => a + r.qty, 0);

  return (
    <>
      <h1>Consultation des lignes de tickets</h1>
      <PeriodFilter base="/app/ventes/lignes" from={f.from} to={f.to} search={q} searchLabel="Article">
        {per.autres && per.visibles.length > 1 && <ChoixEtablissements options={per.visibles} value={per.choix} />}
      </PeriodFilter>
      <p className="muted">{rows.length} ligne(s) — quantité {qty.toLocaleString("fr-FR")} — total <b>{euros(total)}</b></p>
      <ZoneAjustee>
        <table className="list">
          <thead>
            <tr><th>Ticket</th><th>Date</th><th>Article</th><th className="num">Qté</th><th className="num">PU TTC</th><th className="num">TVA</th><th className="num">Remise</th><th className="num">Total</th><th>Vendeur</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} style={r.cancels ? { color: "#dc2626" } : undefined}>
                <td><Link href={`/app/ventes/${r.saleId}`}>N° {r.number}</Link></td>
                <td>{r.createdAt.toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" })}</td>
                <td>{r.label}{r.note && <div className="muted">📝 {r.note}</div>}</td>
                <td className="num">{r.qty.toLocaleString("fr-FR")}</td>
                <td className="num">{euros(r.unit)}</td>
                <td className="num">{formatVat(r.vat)}</td>
                <td className="num">{r.discount ? euros(r.discount) : ""}</td>
                <td className="num"><b>{euros(r.total)}</b></td>
                <td>{r.seller}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={9} className="muted">Aucune ligne sur cette période.</td></tr>}
          </tbody>
        </table>
      </ZoneAjustee>
    </>
  );
}
