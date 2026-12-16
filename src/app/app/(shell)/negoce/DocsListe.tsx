import { ChoixEtablissements } from "@/components/ChoixEtablissements";
import { codesEtab } from "@/lib/stock-etab";
import { etablissementsFor } from "@/lib/societe";
import { RechercheAssistee } from "@/components/RechercheAssistee";
import { contient } from "@/lib/recherche-texte";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import Link from "next/link";
import { LigneClic } from "@/components/LigneClic";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { STATUTS, TYPES, estType, modifiable, naturesActives, refDoc, signe, statut, type TypeDoc } from "@/lib/negoce";

type SP = { origine?: string; etab?: string; type?: string; client?: string; statut?: string; du?: string; au?: string; q?: string; ok?: string };

/** Liste des pièces de vente négoce (consultation, ou seulement les pièces modifiables). */
export async function DocsListe({ mode, searchParams }: { mode: "consultation" | "modification"; searchParams: Promise<SP> }) {
  const { tenant, ecrire } = await requireRight("gestion");
  const sp = await searchParams;
  const base = `/app/negoce/${mode}`;
  const etabs = etablissementsFor(tenant.settings).etablissements;
  const etab = codesEtab(sp.etab, tenant.settings);
  const all = await db.query.salesDocs.findMany({ where: eq(schema.salesDocs.tenantId, tenant.id), orderBy: [desc(schema.salesDocs.date), desc(schema.salesDocs.createdAt)] });
  const clients = [...new Set(all.map((d) => d.customerName))].sort((a, b) => a.localeCompare(b, "fr"));
  const ici = `${base}?${new URLSearchParams(Object.entries({ origine: sp.origine, type: sp.type, etab: etab.join(",") || undefined, client: sp.client, statut: sp.statut, du: sp.du, au: sp.au, q: sp.q }).filter(([, v]) => v !== undefined) as [string, string][]).toString()}`;
  const q = (sp.q ?? "").trim().toLowerCase();
  // GYL 10 déc. : par défaut, les dates du filtre sont celles du jour ; « Tout afficher » les vide.
  const auj = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
  const du = sp.du ?? auj, au = sp.au ?? auj;
  const origDe = (d: { infos?: { origine?: string } | null }) => (d.infos?.origine === "caisse" ? "caisse" : "negoce");
  const rows = all.filter((d) =>
    (!sp.origine || origDe(d) === sp.origine) && (!sp.type || d.type === sp.type) && (!sp.client || contient(d.customerName, sp.client)) &&
    (!sp.statut || d.status === sp.statut) && (!etab.length || etab.includes(d.infos?.etablissement ?? "")) && (!du || d.date >= du) && (!au || d.date <= au) &&
    (!q || refDoc(d.type, d.number).toLowerCase().includes(q) || (d.customerRef ?? "").toLowerCase().includes(q) || d.lines.some((l) => l.name.toLowerCase().includes(q))));
  const qte = (d: (typeof all)[number]) => d.lines.reduce((t, l) => t + (Number(l.qty) || 0), 0);
  // Statuts proposés : ceux de la nature choisie, sinon tous (libellé unique).
  const statuts: [string, string][] = estType(sp.type)
    ? Object.entries(STATUTS[sp.type]).map(([k, v]) => [k, v.label])
    : [...new Map(Object.values(STATUTS).flatMap((m) => Object.entries(m).map(([k, v]) => [k, v.label] as [string, string]))).entries()];
  return (
    <>
      <h1>{mode === "consultation" ? "Consultation des ventes négoce" : "Modification des ventes négoce"}</h1>
      {sp.ok && <p className="ok">✅ {sp.ok}</p>}
      <form data-filtres key={`${sp.origine}|${sp.type}|${sp.etab}|${sp.client}|${sp.statut}|${du}|${au}`} className="card row ach-filtres filtres-1l" style={{ alignItems: "center", marginBottom: ".5rem" }}>
        <div className="field"><label htmlFor="f-or">Origine</label>
          <select id="f-or" name="origine" defaultValue={sp.origine ?? ""}><option value="">Toutes</option><option value="caisse">Caisse</option><option value="negoce">Négoce</option></select></div>
        <div className="field"><label htmlFor="f-type">Pièce</label>
          <select id="f-type" name="type" defaultValue={sp.type ?? ""}><option value="">Toutes</option>{(Object.keys(TYPES) as TypeDoc[]).filter((t) => naturesActives(tenant.settings.company).includes(t) || all.some((d) => d.type === t)).map((t) => <option key={t} value={t}>{TYPES[t].label}</option>)}</select></div>
        <div className="field"><label htmlFor="f-cl">Client</label>
          <RechercheAssistee type="client" id="f-cl" name="client" defaultValue={sp.client ?? ""} placeholder="Tous" ariaLabel="Client" /></div>
        {etabs.length > 1 && <ChoixEtablissements options={etabs} value={etab} />}
        {mode === "consultation" && (
          <div className="field"><label htmlFor="f-statut">Statut</label>
            <select id="f-statut" name="statut" defaultValue={sp.statut ?? ""}><option value="">Tous</option>{statuts.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        )}
        <div className="field"><label htmlFor="f-du">Du</label><input id="f-du" type="date" name="du" defaultValue={du} /></div>
        <div className="field"><label htmlFor="f-au">Au</label><input id="f-au" type="date" name="au" defaultValue={au} /></div>
        <Link className="btn" href={`${base}?du=&au=`}>Tout afficher</Link>
      </form>
      <ZoneAjustee>
        <table className="list an-liste pieces-table">
          <thead><tr><th>Pièce</th><th>N°</th><th>Origine</th><th>Date</th><th>Client</th><th>Réf. client</th><th className="num">Lignes</th><th className="num">Quantité</th><th className="num">Montant HT</th><th>Statut</th>{mode === "modification" && <th />}</tr></thead>
          <tbody>
            {rows.map((d) => {
              const st = statut(d.type, d.status);
              return (
                <Row key={d.id} consultation={mode === "consultation"} href={`/app/negoce/fiche?id=${d.id}&lecture=1&retour=${encodeURIComponent(ici)}`}>
                  <td>{TYPES[d.type as TypeDoc]?.court ?? d.type}</td>
                  <td>{mode === "consultation" ? refDoc(d.type, d.number) : <Link href={`/app/negoce/fiche?id=${d.id}`}>{refDoc(d.type, d.number)}</Link>}</td>
                  <td title={d.infos?.caisse ? `Caisse ${d.infos.caisse}` : undefined}><span style={{ color: origDe(d) === "caisse" ? "#4f46e5" : "#0f766e" }}>● {origDe(d) === "caisse" ? `Caisse${d.infos?.caisse ? " " + d.infos.caisse : ""}` : "Négoce"}</span></td>
                  <td>{d.date.split("-").reverse().join("/")}</td>
                  <td>{d.customerName}</td>
                  <td>{d.customerRef ?? ""}</td>
                  <td className="num">{d.lines.length}</td>
                  <td className="num">{qte(d).toLocaleString("fr-FR")}</td>
                  <td className="num">{euros(signe(d.type) * d.totalHtCents)}</td>
                  <td><span className="badge" style={{ background: st.bg, color: st.color }}>{st.label}</span></td>
                  {mode === "modification" && <td className="num">{modifiable(d) && ecrire ? <Link className="btn btn-sm" href={`/app/negoce/fiche?id=${d.id}`}>Modifier</Link> : <span className="muted" title={d.type === "facture" || d.type === "avoir" || d.type === "avoir_stock" || d.type === "livraison" || d.type === "retour" ? "Pièce validée : corriger par un avoir ou un retour" : "Pièce soldée, livrée ou annulée"}>Non modifiable</span>}</td>}
                </Row>
              );
            })}
            {!rows.length && <tr><td colSpan={11} className="muted">Aucune pièce de vente négoce.</td></tr>}
          </tbody>
          {rows.length > 1 && <tfoot><tr><th colSpan={7}>{rows.length} pièces</th><th className="num">{rows.reduce((t, d) => t + qte(d), 0).toLocaleString("fr-FR")}</th><th className="num">{euros(rows.reduce((t, d) => t + d.totalHtCents, 0))}</th><th colSpan={2} /></tr></tfoot>}
        </table>
      </ZoneAjustee>
    </>
  );
}

function Row({ consultation, href, children }: { consultation: boolean; href: string; children: React.ReactNode }) {
  return consultation ? <LigneClic double href={href} titre="Double-clic pour ouvrir la pièce en lecture">{children}</LigneClic> : <tr>{children}</tr>;
}
