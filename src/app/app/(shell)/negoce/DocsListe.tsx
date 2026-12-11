import { ZoneAjustee } from "@/components/ZoneAjustee";
import Link from "next/link";
import { LigneClic } from "@/components/LigneClic";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { STATUTS, TYPES, estType, modifiable, naturesActives, refDoc, signe, statut, type TypeDoc } from "@/lib/negoce";

type SP = { type?: string; client?: string; statut?: string; du?: string; au?: string; q?: string; ok?: string };

/** Liste des pièces de vente négoce (consultation, ou seulement les pièces modifiables). */
export async function DocsListe({ mode, searchParams }: { mode: "consultation" | "modification"; searchParams: Promise<SP> }) {
  const { tenant } = await requireRight("gestion");
  const sp = await searchParams;
  const base = `/app/negoce/${mode}`;
  const all = await db.query.salesDocs.findMany({ where: eq(schema.salesDocs.tenantId, tenant.id), orderBy: [desc(schema.salesDocs.date), desc(schema.salesDocs.createdAt)] });
  const clients = [...new Set(all.map((d) => d.customerName))].sort((a, b) => a.localeCompare(b, "fr"));
  const ici = `${base}?${new URLSearchParams(Object.entries({ type: sp.type, client: sp.client, statut: sp.statut, du: sp.du, au: sp.au, q: sp.q }).filter(([, v]) => v !== undefined) as [string, string][]).toString()}`;
  const q = (sp.q ?? "").trim().toLowerCase();
  // GYL 10 déc. : par défaut, les dates du filtre sont celles du jour ; « Tout afficher » les vide.
  const auj = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
  const du = sp.du ?? auj, au = sp.au ?? auj;
  const rows = all.filter((d) =>
    (mode !== "modification" || modifiable(d)) && (!sp.type || d.type === sp.type) && (!sp.client || d.customerName === sp.client) &&
    (!sp.statut || d.status === sp.statut) && (!du || d.date >= du) && (!au || d.date <= au) &&
    (!q || refDoc(d.type, d.number).toLowerCase().includes(q) || (d.customerRef ?? "").toLowerCase().includes(q) || d.lines.some((l) => l.name.toLowerCase().includes(q))));
  const statuts = estType(sp.type) ? Object.entries(STATUTS[sp.type]) : [];
  return (
    <>
      <div className="row">
        <h1>{mode === "consultation" ? "Consultation des ventes négoce" : "Modification des ventes négoce"}</h1>
        <span className="spacer" />
        <Link className="btn btn-primary" href="/app/negoce/saisie">+ Nouvelle pièce</Link>
      </div>
      {sp.ok && <p className="ok">✅ {sp.ok}</p>}
      <div className="chips">
        <Link className={`chip ${!sp.type ? "on" : ""}`} href={`${base}?${new URLSearchParams(Object.entries({ du: sp.du, au: sp.au, client: sp.client, q: sp.q }).filter(([, v]) => v !== undefined) as [string, string][]).toString()}`}>Toutes</Link>
        {(Object.keys(TYPES) as TypeDoc[]).filter((t) => naturesActives(tenant.settings.company).includes(t) || all.some((d) => d.type === t)).map((t) => <Link key={t} className={`chip ${sp.type === t ? "on" : ""}`} href={`${base}?${new URLSearchParams(Object.entries({ type: t, du: sp.du, au: sp.au, client: sp.client, q: sp.q }).filter(([, v]) => v !== undefined) as [string, string][]).toString()}`}>{TYPES[t].pluriel} ({all.filter((d) => d.type === t && (mode !== "modification" || modifiable(d))).length})</Link>)}
      </div>
      <form data-filtres key={`${sp.type}|${sp.client}|${sp.statut}|${du}|${au}`} className="card row ach-filtres filtres-1l" style={{ alignItems: "center", marginBottom: ".5rem" }}>
        {sp.type && <input type="hidden" name="type" value={sp.type} />}
        <div className="field"><label htmlFor="n-q">N°, référence ou article</label><input id="n-q" name="q" defaultValue={sp.q ?? ""} /></div>
        <div className="field"><label htmlFor="n-cl">Client</label><select id="n-cl" name="client" defaultValue={sp.client ?? ""}><option value="">Tous</option>{clients.map((c) => <option key={c}>{c}</option>)}</select></div>
        {statuts.length > 0 && <div className="field"><label htmlFor="n-st">Statut</label><select id="n-st" name="statut" defaultValue={sp.statut ?? ""}><option value="">Tous</option>{statuts.map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>}
        <div className="field"><label htmlFor="n-du">Du</label><input id="n-du" type="date" name="du" defaultValue={du} /></div>
        <div className="field"><label htmlFor="n-au">Au</label><input id="n-au" type="date" name="au" defaultValue={au} /></div>
        <Link className="btn" href={`${base}?du=&au=${sp.type ? `&type=${sp.type}` : ""}`}>Tout afficher</Link>
      </form>
      <ZoneAjustee>
        <table className="list an-liste">
          <thead><tr><th>Pièce</th><th>N°</th><th>Date</th><th>Client</th><th>Réf. client</th><th className="num">Lignes</th><th className="num">Total HT</th><th className="num">Total TTC</th><th>Statut</th><th /></tr></thead>
          <tbody>
            {rows.map((d) => {
              const st = statut(d.type, d.status);
              return (
                <Row key={d.id} consultation={mode === "consultation"} href={`/app/negoce/fiche?id=${d.id}&lecture=1&retour=${encodeURIComponent(ici)}`}>
                  <td>{TYPES[d.type as TypeDoc]?.court ?? d.type}</td>
                  <td>{mode === "consultation" ? refDoc(d.type, d.number) : <Link href={`/app/negoce/fiche?id=${d.id}`}>{refDoc(d.type, d.number)}</Link>}</td>
                  <td>{d.date.split("-").reverse().join("/")}</td>
                  <td>{d.customerName}</td>
                  <td>{d.customerRef ?? ""}</td>
                  <td className="num">{d.lines.length}</td>
                  <td className="num">{euros(signe(d.type) * d.totalHtCents)}</td>
                  <td className="num">{euros(signe(d.type) * d.totalTtcCents)}</td>
                  <td><span className="badge" style={{ background: st.bg, color: st.color }}>{st.label}</span></td>
                  <td className="num">{mode === "modification" ? <Link className="btn btn-sm" href={`/app/negoce/fiche?id=${d.id}`}>Modifier</Link> : <a className="btn btn-sm" href={`/app/negoce/imprimer?id=${d.id}`} target="_blank" rel="noreferrer">Imprimer</a>}</td>
                </Row>
              );
            })}
            {!rows.length && <tr><td colSpan={10} className="muted">Aucune pièce.</td></tr>}
          </tbody>
          {rows.length > 1 && <tfoot><tr><th colSpan={6}>{rows.length} pièces</th><th className="num">{euros(rows.reduce((s, d) => s + d.totalHtCents, 0))}</th><th className="num">{euros(rows.reduce((s, d) => s + d.totalTtcCents, 0))}</th><th colSpan={2} /></tr></tfoot>}
        </table>
      </ZoneAjustee>
    </>
  );
}

function Row({ consultation, href, children }: { consultation: boolean; href: string; children: React.ReactNode }) {
  return consultation ? <LigneClic double href={href} titre="Double-clic pour ouvrir la pièce en lecture">{children}</LigneClic> : <tr>{children}</tr>;
}
