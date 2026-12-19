import { FUSEAU } from "@/lib/fuseau";
import { ExportTableau } from "@/components/ExportTableau";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { INV_STATUS, ref } from "@/lib/achats";
import { etablissementsInventaire } from "@/lib/inventaire-etab";
import { lirePreference } from "@/app/app/preferences-actions";
import { listeDepots } from "@/lib/inventaire-depots";

export default async function Inventaires({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; etab?: string }> }) {
  const { tenant, d } = await requireRight("gestion");
  const sp = await searchParams;
  const pref = (await lirePreference("etablissement")) as string | null;
  const { liste: etabsVisibles } = etablissementsInventaire(tenant.settings, { gerant: d.gerant, autres: d.action("stockAutres"), pref });
  const visibles = new Set(etabsVisibles.map((e) => e.code));
  const nomEtab = new Map(etabsVisibles.map((e) => [e.code, e.name]));
  // Un établissement masqué le reste ; les anciens inventaires (sans établissement) restent visibles.
  const tous = (await db.query.inventories.findMany({ where: eq(schema.inventories.tenantId, tenant.id), orderBy: desc(schema.inventories.number) })).filter((i) => !i.etablissement || visibles.has(i.etablissement));
  const rows = sp.etab ? tous.filter((i) => i.etablissement === sp.etab) : tous;
  const parEtab = new Map<string, { n: number; encours: number; ecart: number }>();
  for (const i of tous) {
    const k = i.etablissement ?? "";
    const x = parEtab.get(k) ?? { n: 0, encours: 0, ecart: 0 };
    x.n++; if (i.status === "en_cours") x.encours++; x.ecart += i.lines.filter((l) => l.counted !== null && l.counted !== l.expected).length;
    parEtab.set(k, x);
  }
  return (
    <>
      <h1>Inventaires</h1>
      {sp.ok === "abandon" && <p className="ok">Inventaire abandonné : aucun stock n&apos;a été modifié.</p>}
      {sp.err === "vide" && <p className="error">Aucun article suivi en stock pour cet inventaire.</p>}
      <div className="row" style={{ margin: ".3rem 0", gap: ".5rem" }}>
        <Link className="btn btn-primary btn-sm" href="/app/stock/inventaires/nouveau">Créer un inventaire</Link>
        <form data-filtres className="row" method="get" style={{ gap: ".4rem" }}>
          <label htmlFor="f-etab" style={{ margin: 0 }}>Établissement</label>
          <select id="f-etab" name="etab" defaultValue={sp.etab ?? ""}><option value="">Tous</option>{etabsVisibles.map((e) => <option key={e.code} value={e.code}>{e.code} · {e.name}</option>)}</select>
        </form>
        {[...parEtab.entries()].map(([k, x]) => <span key={k} className="badge" title={`${x.n} inventaire(s), ${x.encours} en cours, ${x.ecart} ligne(s) avec écart`}>{k ? `${k} · ${nomEtab.get(k) ?? k}` : "Sans établissement"} : {x.n}{x.encours ? ` (${x.encours} en cours)` : ""}</span>)}
      </div>
      <ZoneAjustee>
        <ExportTableau cible="tbl-inventaires" titre="Inventaires" />
        <table className="list" id="tbl-inventaires">
          <thead><tr><th>N°</th><th>Établissement</th><th>Dépôts</th><th>Type</th><th>Date</th><th>Libellé</th><th>Stock bloqué le</th><th className="num">Articles</th><th className="num">Comptés</th><th className="num">Avec écart</th><th>Statut</th></tr></thead>
          <tbody>
            {rows.map((i) => {
              const counted = i.lines.filter((l) => l.counted !== null);
              const st = INV_STATUS[i.status] ?? INV_STATUS.en_cours;
              return (
                <tr key={i.id}>
                  <td><Link href={`/app/stock/inventaires/fiche?id=${i.id}`}>{ref("I", i.number)}</Link></td>
                  <td>{i.etablissement ? `${i.etablissement} · ${nomEtab.get(i.etablissement) ?? ""}` : "—"}</td>
                  <td>{listeDepots(i.depot).join(", ") || "Stock total"}</td>
                  <td>{i.type === "total" ? "Total" : "Tournant"}</td>
                  <td>{i.dateInventaire ? i.dateInventaire.split("-").reverse().join("/") : ""}</td>
                  <td>{i.label}</td>
                  <td>{i.createdAt.toLocaleDateString("fr-FR", { timeZone: FUSEAU })} · {i.createdBy}</td>
                  <td className="num">{i.lines.length}</td>
                  <td className="num">{counted.length}</td>
                  <td className="num">{counted.filter((l) => l.counted !== l.expected).length}</td>
                  <td><span className="badge" style={{ background: st.bg, color: st.color }}>{st.label}</span>{i.validatedAt && <small className="muted"> le {i.validatedAt.toLocaleDateString("fr-FR", { timeZone: FUSEAU })}</small>}</td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={11} className="muted">Aucun inventaire.</td></tr>}
          </tbody>
        </table>
      </ZoneAjustee>
    </>
  );
}
