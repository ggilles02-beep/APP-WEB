import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { TABLES, compter, lignes, texteCellule } from "@/lib/tables";
import { logEvent } from "@/lib/events";

type SP = { t?: string; q?: string; tri?: string; sens?: string; page?: string };

/** Data › Tables : chaque table de la base, en lecture seule, limitée à l'entreprise (gérant seulement). */
export default async function Tables({ searchParams }: { searchParams: Promise<SP> }) {
  const { user, tenant, d } = await requireUser();
  if (!d.gerant) redirect("/app?refus=1");
  const sp = await searchParams;
  const t = TABLES.find((x) => x.nom === sp.t);
  if (!t) {
    const n = await compter(tenant.id);
    return (
      <>
        <h1>Tables de la base de données</h1>
        <p className="muted" style={{ marginTop: "-.5rem" }}>Toutes les données de l&apos;application sont dans une base PostgreSQL. Chaque table s&apos;affiche ici en lecture seule, limitée aux données de ton entreprise, avec recherche, tri et export.</p>
        <table className="list an-liste">
          <thead><tr><th>Table</th><th>Nom technique</th><th>Contenu</th><th className="num">Lignes</th></tr></thead>
          <tbody>
            {TABLES.map((x) => (
              <tr key={x.nom}>
                <td><Link href={`/app/data/tables?t=${x.nom}`}>{x.label}</Link></td>
                <td><code>{x.nom}</code></td>
                <td className="muted">{x.description}</td>
                <td className="num">{(n.get(x.nom) ?? 0).toLocaleString("fr-FR")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </>
    );
  }
  const r = await lignes(t, tenant.id, { q: sp.q?.trim(), tri: sp.tri, sens: sp.sens, page: Number(sp.page) || 1 });
  if (r.page === 1 && !sp.q) await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "export", message: `Consultation de la table ${t.nom}` });
  const pages = Math.max(1, Math.ceil(r.total / r.taille));
  const lien = (o: Partial<SP>) => { const u = new URLSearchParams({ t: t.nom, ...(sp.q ? { q: sp.q } : {}), tri: r.tri, sens: sp.sens ?? "", page: String(r.page), ...o } as Record<string, string>); return `/app/data/tables?${u}`; };
  const sensActuel = sp.sens === "asc" ? "asc" : sp.sens === "desc" ? "desc" : r.tri === "created_at" ? "desc" : "asc";
  const exp = new URLSearchParams({ t: t.nom, ...(sp.q ? { q: sp.q } : {}), tri: r.tri, sens: sensActuel });
  return (
    <>
      <div className="row">
        <h1>{t.label} <small className="muted"><code>{t.nom}</code></small></h1>
        <span className="spacer" />
        <Link className="btn" href="/app/data/tables">Toutes les tables</Link>
        <a className="btn btn-primary" href={`/app/data-export?${exp}`}>Exporter (CSV)</a>
      </div>
      <form className="card row ach-filtres" style={{ alignItems: "flex-end", marginBottom: ".8rem" }}>
        <input type="hidden" name="t" value={t.nom} />
        <div className="field" style={{ flex: 1 }}><label htmlFor="tb-q">Rechercher dans toutes les colonnes</label><input id="tb-q" name="q" defaultValue={sp.q ?? ""} /></div>
        <button className="btn">Rechercher</button>
        <span className="muted">{r.total.toLocaleString("fr-FR")} ligne(s) · page {r.page} / {pages}</span>
      </form>
      <div className="tb-grille">
        <table className="list an-liste">
          <thead>
            <tr>{r.cols.map((c) => {
              const actif = c.nom === r.tri;
              return <th key={c.nom}><Link href={lien({ tri: c.nom, sens: actif && sensActuel === "asc" ? "desc" : "asc", page: "1" })} title={c.type}>{c.nom}{actif ? (sensActuel === "asc" ? " ▲" : " ▼") : ""}</Link></th>;
            })}</tr>
          </thead>
          <tbody>
            {r.rows.map((row, i) => (
              <tr key={i}>{r.cols.map((c) => { const v = texteCellule(row[c.nom]); return <td key={c.nom} title={v.length > 60 ? v.slice(0, 2000) : undefined}>{v.length > 60 ? v.slice(0, 60) + "…" : v}</td>; })}</tr>
            ))}
            {!r.rows.length && <tr><td colSpan={r.cols.length} className="muted">Aucune ligne.</td></tr>}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="row" style={{ marginTop: ".8rem", gap: ".5rem" }}>
          {r.page > 1 && <Link className="btn btn-sm" href={lien({ page: String(r.page - 1) })}>← Précédente</Link>}
          {r.page < pages && <Link className="btn btn-sm" href={lien({ page: String(r.page + 1) })}>Suivante →</Link>}
        </div>
      )}
    </>
  );
}
