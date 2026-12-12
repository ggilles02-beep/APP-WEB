import Link from "next/link";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { joursRetard } from "@/lib/abonnements";
import { socNum } from "@/lib/societe";
import { refDoc } from "@/lib/negoce";
import { aujourdhui } from "@/lib/negoce-serveur";
import { relancerFacture } from "./actions";

const fr = (d?: string | null) => (d ? d.split("-").reverse().join("/") : "—");
const VUES: Record<string, string> = { arelancer: "À relancer", retard: "En retard", aecheoir: "Non échues", toutes: "Toutes impayées", jamais: "Jamais relancées" };

/** Factures impayées : relance à 3 niveaux (un courrier différent par niveau, tracé sur la facture). */
export default async function Relances({ searchParams }: { searchParams: Promise<{ vue?: string; q?: string }> }) {
  const { tenant, ecrire, d } = await requireRight("gestion");
  const delais = [1, 2, 3].map((n) => socNum(tenant.settings, "relances", `delai${n}`));
  const sp = await searchParams;
  const vue = sp.vue && sp.vue in VUES ? sp.vue : "arelancer", q = (sp.q ?? "").trim().toLowerCase();
  const j = aujourdhui();
  const factures = await db.query.salesDocs.findMany({ where: and(eq(schema.salesDocs.tenantId, tenant.id), eq(schema.salesDocs.type, "facture"), eq(schema.salesDocs.status, "a_regler")) });
  const rel = factures.length ? await db.query.relancesFactures.findMany({ where: and(eq(schema.relancesFactures.tenantId, tenant.id), inArray(schema.relancesFactures.docId, factures.map((f) => f.id))) }) : [];
  const parDoc = new Map<string, typeof rel>();
  for (const r of rel) parDoc.set(r.docId, [...(parDoc.get(r.docId) ?? []), r]);
  const ech = (f: (typeof factures)[number]) => f.dueDate ?? f.date;
  const enRetard = factures.filter((f) => ech(f) < j);
  const niveauDu = (f: (typeof factures)[number]) => { const t = joursRetard(ech(f), j); return ech(f) < j ? delais.filter((x) => t >= x).length : 0; };
  const aRelancer = factures.filter((f) => niveauDu(f) > Math.max(0, ...(parDoc.get(f.id) ?? []).map((x) => x.niveau)));
  const liste = factures
    .filter((f) => (vue === "toutes" ? true : vue === "arelancer" ? aRelancer.includes(f) : vue === "retard" ? ech(f) < j : vue === "aecheoir" ? ech(f) >= j : !parDoc.has(f.id)) && (!q || f.customerName.toLowerCase().includes(q)))
    .sort((a, b) => ech(a).localeCompare(ech(b)));
  const ici = `/app/negoce/relances?vue=${vue}${q ? `&q=${encodeURIComponent(q)}` : ""}`;
  return (
    <>
      <h1>Relances</h1>
      <div className="stats">
        <div className="stat"><span>Factures en retard</span><b>{enRetard.length}</b></div>
        <div className="stat"><span>Montant en retard TTC</span><b>{euros(enRetard.reduce((s, f) => s + f.totalTtcCents, 0))}</b></div>
        <div className="stat"><span>À relancer</span><b>{aRelancer.length}</b></div>
        <div className="stat"><span>Jamais relancées</span><b>{enRetard.filter((f) => !parDoc.has(f.id)).length}</b></div>
      </div>
      <form data-filtres className="card row filtres-1l" style={{ alignItems: "flex-end", marginBottom: ".4rem" }}>
        <div className="field"><label htmlFor="r-v">Vue</label><select id="r-v" name="vue" defaultValue={vue}>{Object.entries(VUES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div className="field"><label htmlFor="r-q">Client</label><input id="r-q" name="q" defaultValue={sp.q ?? ""} /></div>
        {d.gerant && <Link className="btn" href="/app/parametres/societe/relances" data-pleine-page>Réglages et modèles (Administration)</Link>}
      </form>
      <table className="list an-liste">
        <thead><tr><th>Facture</th><th>Client</th><th>Date</th><th>Échéance</th><th className="num">Retard (j)</th><th className="num">TTC</th><th>Relances</th>{ecrire && <th>Relancer</th>}</tr></thead>
        <tbody>
          {liste.map((f) => {
            const r = (parDoc.get(f.id) ?? []).sort((a, b) => a.niveau - b.niveau || a.date.localeCompare(b.date));
            const retard = joursRetard(ech(f), j), fait = Math.max(0, ...r.map((x) => x.niveau)), prochain = Math.min(3, fait + 1);
            return (
              <tr key={f.id}>
                <td><Link href={`/app/negoce/fiche?id=${f.id}&lecture=1&retour=${encodeURIComponent(ici)}`} data-pleine-page>{refDoc("facture", f.number)}</Link></td>
                <td>{f.customerName}</td><td>{fr(f.date)}</td><td>{fr(ech(f))}</td>
                <td className="num" style={ech(f) < j ? { color: "#dc2626", fontWeight: 600 } : undefined}>{ech(f) < j ? retard : "—"}</td>
                <td className="num">{euros(f.totalTtcCents)}</td>
                <td>{r.length ? r.map((x) => `${x.niveau}ᵉ ${fr(x.date)}`).join(" · ") : "—"}</td>
                {ecrire && (
                  <td>
                    <form action={relancerFacture} className="row" style={{ gap: ".25rem" }}>
                      <input type="hidden" name="id" value={f.id} /><input type="hidden" name="retour" value={ici} />
                      {[1, 2, 3].map((n) => <button key={n} name="niveau" value={n} className={`btn btn-sm${n === prochain ? " btn-primary" : ""}`} title={`Relance niveau ${n}`}>{n}</button>)}
                    </form>
                  </td>
                )}
              </tr>
            );
          })}
          {!liste.length && <tr><td colSpan={ecrire ? 8 : 7} className="muted">Aucune facture.</td></tr>}
        </tbody>
      </table>
    </>
  );
}
