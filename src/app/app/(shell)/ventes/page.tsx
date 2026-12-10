import { ZoneAjustee } from "@/components/ZoneAjustee";
import Link from "next/link";
import { and, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { euros } from "@/lib/money";
import { betweenDays } from "@/lib/periode";
import { caissesFor } from "@/lib/metiers";
import { etablissementsFor } from "@/lib/societe";
import { etabVente } from "@/lib/ventes-etab";
import { lirePreference } from "@/app/app/preferences-actions";

const jourParis = () => new Date().toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" });
const valide = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : undefined);
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Consultation des tickets (Gestion › Vente détail) : tous les établissements de la société, ou par établissement (GYL 10 déc.). */
export default async function VentesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant, d } = await requireUser();
  const sp = await searchParams;
  const s = tenant.settings;
  const du = valide(sp.du) ?? jourParis();
  const au0 = valide(sp.au) ?? jourParis();
  const au = au0 < du ? du : au0;
  const vue = sp.vue === "etab" ? "etab" : "tickets";
  const { etablissements } = etablissementsFor(s);
  const caisses = caissesFor(s);
  // Sans le droit « ventes des autres établissements », seulement l'établissement de travail.
  const autres = d.gerant || d.action("ventesAutres");
  const pref = (await lirePreference("etablissement")) as string | null;
  const mien = etablissements.find((e) => e.code === pref)?.code ?? etablissements[0]?.code ?? "E01";
  const etabsVisibles = autres ? etablissements : etablissements.filter((e) => e.code === mien);
  const etab = autres ? (etablissements.some((e) => e.code === sp.etab) ? sp.etab! : "") : mien;
  const caisse = caisses.some((c) => c.code === sp.caisse) ? sp.caisse! : "";
  const q = norm((sp.q ?? "").trim());

  const rows = await db
    .select({
      id: schema.sales.id,
      number: schema.sales.number,
      createdAt: schema.sales.createdAt,
      total: schema.sales.totalCents,
      remise: schema.sales.discountCents,
      closureId: schema.sales.closureId,
      cancels: schema.sales.cancelsSaleId,
      extra: schema.sales.extra,
      caisseCode: schema.days.caisseCode,
      seller: schema.users.name,
      customer: schema.customers.name,
      articles: sql<number>`(select coalesce(sum(${schema.saleLines.quantity}), 0) from ${schema.saleLines} where ${schema.saleLines.saleId} = ${schema.sales.id})`,
    })
    .from(schema.sales)
    .leftJoin(schema.days, eq(schema.days.id, schema.sales.dayId))
    .leftJoin(schema.users, eq(schema.users.id, schema.sales.userId))
    .leftJoin(schema.customers, eq(schema.customers.id, schema.sales.customerId))
    .where(and(eq(schema.sales.tenantId, tenant.id), betweenDays(schema.sales.createdAt, du, au)))
    .orderBy(desc(schema.sales.number))
    .limit(20000);
  const caisseDe = (r: (typeof rows)[number]) => r.caisseCode ?? caisses.find((c) => c.label === r.extra.caisse)?.code ?? "";
  const lignes = rows
    .map((r) => ({ ...r, etab: etabVente(s, r.extra, caisseDe(r)), caisse: caisseDe(r) }))
    .filter((r) => etabsVisibles.some((e) => e.code === r.etab) || (autres && !etablissements.some((e) => e.code === r.etab)))
    .filter((r) => !etab || r.etab === etab)
    .filter((r) => !caisse || r.caisse === caisse)
    .filter((r) => !q || norm(`${r.number} ${r.customer ?? ""} ${r.seller ?? ""}`).includes(q));
  const cancelled = new Set(rows.map((r) => r.cancels).filter(Boolean));
  const nomEtab = (c: string) => etablissements.find((e) => e.code === c)?.name ?? c;
  const nomCaisse = (c: string) => caisses.find((x) => x.code === c)?.label ?? c;

  // Synthèse par établissement et par caisse (les annulations, négatives, se déduisent).
  type Tot = { tickets: number; articles: number; ca: number; remise: number };
  const vide = (): Tot => ({ tickets: 0, articles: 0, ca: 0, remise: 0 });
  const add = (t: Tot, r: (typeof lignes)[number]) => { t.tickets += r.cancels ? -1 : 1; t.articles += Number(r.articles); t.ca += r.total; t.remise += r.remise; };
  const parEtab = new Map<string, Tot>(), parCaisse = new Map<string, Tot>();
  const total = vide();
  for (const r of lignes) {
    add(total, r);
    if (!parEtab.has(r.etab)) parEtab.set(r.etab, vide());
    add(parEtab.get(r.etab)!, r);
    const k = `${r.etab}|${r.caisse}`;
    if (!parCaisse.has(k)) parCaisse.set(k, vide());
    add(parCaisse.get(k)!, r);
  }
  const ordreEtab = (a: string, b: string) => etablissements.findIndex((e) => e.code === a) - etablissements.findIndex((e) => e.code === b);
  const pct = (x: number) => (total.ca ? `${((x * 100) / total.ca).toFixed(1).replace(".", ",")} %` : "");
  const panier = (t: Tot) => (t.tickets > 0 ? euros(Math.round(t.ca / t.tickets)) : "");
  const qs = (patch: Record<string, string>) => `?${new URLSearchParams(Object.entries({ du, au, etab, caisse, q: sp.q ?? "", vue, ...patch }).filter(([, v]) => v) as [string, string][]).toString()}`;
  const clients = s.modules.clients;
  const plusieurs = etablissements.length > 1;

  return (
    <>
      <div className="row">
        <h1>Consultation des tickets</h1>
        <span className="spacer" />
        <div className="tabs" style={{ margin: 0 }}>
          <Link className={`tab ${vue === "tickets" ? "on" : ""}`} href={qs({ vue: "tickets" })}>Tickets</Link>
          <Link className={`tab ${vue === "etab" ? "on" : ""}`} href={qs({ vue: "etab" })}>Ventes par établissement</Link>
        </div>
      </div>
      <form className="card row filtres" style={{ width: "fit-content", flexWrap: "nowrap" }}>
        <input type="hidden" name="vue" value={vue} />
        <div className="field"><label htmlFor="du">Du</label><input id="du" name="du" type="date" defaultValue={du} /></div>
        <div className="field"><label htmlFor="au">Au</label><input id="au" name="au" type="date" defaultValue={au} /></div>
        {(plusieurs || !autres) && (
          <div className="field"><label htmlFor="etab">Établissement</label>
            <select id="etab" name="etab" defaultValue={etab} style={{ maxWidth: "12rem" }}>
              {autres && <option value="">Tous</option>}
              {etabsVisibles.map((e) => <option key={e.code} value={e.code}>{e.code} · {e.name}</option>)}
            </select>
          </div>
        )}
        {caisses.length > 1 && (
          <div className="field"><label htmlFor="caisse">Caisse</label>
            <select id="caisse" name="caisse" defaultValue={caisse} style={{ maxWidth: "12rem" }}>
              <option value="">Toutes</option>
              {caisses.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
            </select>
          </div>
        )}
        {vue === "tickets" && <div className="field"><label htmlFor="q">Recherche</label><input id="q" name="q" defaultValue={sp.q ?? ""} placeholder="N°, client ou vendeur" style={{ width: "11rem" }} /></div>}
        <button className="btn btn-primary">Afficher</button>
      </form>
      <ZoneAjustee>
        {vue === "tickets" ? (
          <table className="list">
            <thead>
              <tr><th>Ticket</th><th>Date</th>{plusieurs && <th>Établissement</th>}<th>Caisse</th><th>Vendeur</th>{clients && <th>Client</th>}<th>Statut</th><th className="num">Articles</th><th className="num">Remise</th><th className="num">Montant TTC</th></tr>
            </thead>
            <tbody>
              {lignes.slice(0, 2000).map((r) => (
                <tr key={r.id}>
                  <td><Link href={`/app/ventes/${r.id}`}>N° {r.number}</Link></td>
                  <td>{r.createdAt.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Paris" })}</td>
                  {plusieurs && <td>{nomEtab(r.etab)}</td>}
                  <td>{r.caisse ? nomCaisse(r.caisse) : r.extra.caisse ?? "—"}</td>
                  <td>{r.seller}</td>
                  {clients && <td>{r.customer ?? "—"}</td>}
                  <td>
                    {r.cancels && <span className="badge" style={{ background: "#fef2f2", color: "#dc2626", marginRight: 4 }}>Annulation ({r.extra.annulation})</span>}
                    {cancelled.has(r.id) && <span className="badge" style={{ background: "#fef2f2", color: "#dc2626", marginRight: 4 }}>Annulé</span>}
                    {r.closureId ? <span className="badge">Clôturée</span> : <span className="badge" style={{ background: "#ecfdf5", color: "#059669" }}>En cours</span>}
                  </td>
                  <td className="num">{Number(r.articles).toLocaleString("fr-FR")}</td>
                  <td className="num">{r.remise ? euros(r.remise) : ""}</td>
                  <td className="num">{euros(r.total)}</td>
                </tr>
              ))}
              {!lignes.length && <tr><td colSpan={10} className="muted">Aucun ticket sur la période.</td></tr>}
              {lignes.length > 0 && (
                <tr style={{ fontWeight: 700 }}>
                  <td colSpan={(plusieurs ? 6 : 5) + (clients ? 1 : 0)}>{total.tickets} ticket{total.tickets > 1 ? "s" : ""}{lignes.length > 2000 ? " (2 000 premiers affichés)" : ""}</td>
                  <td className="num">{total.articles.toLocaleString("fr-FR")}</td>
                  <td className="num">{euros(total.remise)}</td>
                  <td className="num">{euros(total.ca)}</td>
                </tr>
              )}
            </tbody>
          </table>
        ) : (
          <>
            <table className="list">
              <thead><tr><th>Établissement</th><th className="num">Tickets</th><th className="num">Articles</th><th className="num">CA TTC</th><th className="num">Remises</th><th className="num">Panier moyen</th><th className="num">Part du CA</th><th /></tr></thead>
              <tbody>
                {[...parEtab.entries()].sort(([a], [b]) => ordreEtab(a, b)).map(([c, t]) => (
                  <tr key={c}>
                    <td><b>{c} · {nomEtab(c)}</b></td>
                    <td className="num">{t.tickets}</td><td className="num">{t.articles.toLocaleString("fr-FR")}</td><td className="num">{euros(t.ca)}</td>
                    <td className="num">{euros(t.remise)}</td><td className="num">{panier(t)}</td><td className="num">{pct(t.ca)}</td>
                    <td><Link href={qs({ vue: "tickets", etab: c })}>Tickets</Link></td>
                  </tr>
                ))}
                {!parEtab.size && <tr><td colSpan={8} className="muted">Aucune vente sur la période.</td></tr>}
                {parEtab.size > 1 && (
                  <tr style={{ fontWeight: 700 }}><td>Total</td><td className="num">{total.tickets}</td><td className="num">{total.articles.toLocaleString("fr-FR")}</td><td className="num">{euros(total.ca)}</td><td className="num">{euros(total.remise)}</td><td className="num">{panier(total)}</td><td className="num">100 %</td><td /></tr>
                )}
              </tbody>
            </table>
            {parCaisse.size > 0 && (
              <table className="list" style={{ marginTop: ".6rem" }}>
                <thead><tr><th>Établissement</th><th>Caisse</th><th className="num">Tickets</th><th className="num">Articles</th><th className="num">CA TTC</th><th className="num">Remises</th><th className="num">Panier moyen</th><th className="num">Part du CA</th></tr></thead>
                <tbody>
                  {[...parCaisse.entries()].sort(([a], [b]) => ordreEtab(a.split("|")[0], b.split("|")[0]) || a.localeCompare(b)).map(([k, t]) => {
                    const [c, cs] = k.split("|");
                    return (
                      <tr key={k}>
                        <td>{nomEtab(c)}</td><td>{cs ? nomCaisse(cs) : "—"}</td>
                        <td className="num">{t.tickets}</td><td className="num">{t.articles.toLocaleString("fr-FR")}</td><td className="num">{euros(t.ca)}</td>
                        <td className="num">{euros(t.remise)}</td><td className="num">{panier(t)}</td><td className="num">{pct(t.ca)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </>
        )}
      </ZoneAjustee>
    </>
  );
}
