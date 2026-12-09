import Link from "next/link";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { CrumbExtra } from "@/components/CrumbExtra";
import { RevientForm } from "./RevientForm";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import HistoriqueRevients from "./Historique";
import { validerRevient } from "./actions";
import { fraisInitiaux, lignesRevient, optionsRevient } from "./donnees";

const pad = (n: number) => String(n).padStart(5, "0");

/** Achat › Traitements › Calcul du prix de revient d'une réception (GYL 9 déc.). */
export default async function Revient({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant, ecrire } = await requireRight("gestion");
  const sp = await searchParams;
  const rec = sp.reception ? await db.query.receptions.findFirst({ where: and(eq(schema.receptions.id, sp.reception), eq(schema.receptions.tenantId, tenant.id)) }) : undefined;
  const vues = (
    <div className="chips" style={{ marginBottom: ".4rem" }}>
      <Link className={`chip ${sp.vue !== "articles" ? "on" : ""}`} href="/app/achats/traitements?type=revient">Par réception</Link>
      <Link className={`chip ${sp.vue === "articles" ? "on" : ""}`} href="/app/achats/traitements?type=revient&vue=articles">Par article (historique et marges)</Link>
    </div>
  );
  if (!rec && sp.vue === "articles") return <>{vues}<HistoriqueRevients tenantId={tenant.id} sp={sp} /></>;
  if (!rec) {
    const q = (sp.q ?? "").trim().toLowerCase();
    const recs = (await db.query.receptions.findMany({ where: eq(schema.receptions.tenantId, tenant.id), orderBy: desc(schema.receptions.number), limit: 200 }))
      .filter((r) => sp.calcules === "1" || !r.revient).filter((r) => !q || `r${pad(r.number)}`.includes(q) || r.supplier.toLowerCase().includes(q) || (r.deliveryNote ?? "").toLowerCase().includes(q));
    return (
      <>
        {vues}
        {sp.ok && <p className="ok">✅ Prix de revient de la réception {sp.ok} enregistré sur la fiche des articles.</p>}
        <form className="row" style={{ gap: ".5rem", marginBottom: ".5rem" }}>
          <input type="hidden" name="type" value="revient" />
          {sp.calcules === "1" && <input type="hidden" name="calcules" value="1" />}
          <Link className="chk" style={{ margin: 0, display: "inline-flex", alignItems: "center", gap: ".35rem", color: "inherit", textDecoration: "none" }} href={`/app/achats/traitements?type=revient${sp.calcules === "1" ? "" : "&calcules=1"}${sp.q ? `&q=${encodeURIComponent(sp.q)}` : ""}`}>
            <input type="checkbox" checked={sp.calcules === "1"} readOnly tabIndex={-1} style={{ pointerEvents: "none" }} aria-label="Afficher aussi les réceptions déjà calculées" />
            <span>Afficher aussi les réceptions déjà calculées (pour relancer un calcul)</span>
          </Link>
          <input name="q" defaultValue={sp.q} placeholder="N° de réception, fournisseur, BL" aria-label="Recherche" style={{ width: "16rem", height: 26, minHeight: 0 }} />
          <button className="btn btn-sm">Afficher</button>
        </form>
        <ZoneAjustee>
        <table className="list grille-saisie">
          <thead><tr><th>Réception</th><th>Date</th><th>Fournisseur</th><th>BL</th><th className="num">Articles</th><th className="num">Montant HT</th><th>Prix de revient</th></tr></thead>
          <tbody>
            {recs.map((r) => (
              <tr key={r.id}>
                <td><Link href={`/app/achats/traitements?type=revient&reception=${r.id}`}><b>R{pad(r.number)}</b></Link></td>
                <td>{r.createdAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}</td><td>{r.supplier}</td><td>{r.deliveryNote ?? ""}</td>
                <td className="num">{r.lines.length}</td><td className="num">{euros(r.lines.reduce((a, l) => a + Math.round(l.qty * (l.unitCostCents ?? 0)), 0))}</td>
                <td>{r.revient ? <>Calculé le {r.revient.date.split("-").reverse().join("/")} · <Link href={`/app/achats/traitements?type=revient&reception=${r.id}`}>Recalculer</Link></> : <span className="muted">À calculer</span>}</td>
              </tr>
            ))}
            {!recs.length && <tr><td colSpan={7} className="muted">{sp.calcules === "1" ? "Aucune réception." : "Toutes les réceptions ont leur prix de revient."}</td></tr>}
          </tbody>
        </table>
        </ZoneAjustee>
      </>
    );
  }
  const lignes = await lignesRevient(tenant.id, rec);
  const o = optionsRevient(tenant.settings.company, rec);
  const titre = `Prix de revient de la réception R${pad(rec.number)}`;
  return (
    <>
      <CrumbExtra texte={titre} />
      <div className="row" style={{ marginBottom: ".4rem" }}>
        <b>{titre}</b><span className="muted">{rec.supplier}{rec.deliveryNote ? ` · BL ${rec.deliveryNote}` : ""}</span>
        <span className="spacer" />
        <Link className="btn btn-sm" href="/app/achats/traitements?type=revient">Autre réception</Link>
      </div>
      {sp.ok && <p className="ok">✅ Prix de revient enregistré sur la réception et sur la fiche des articles.</p>}
      {rec.revient && !sp.ok && <p className="muted" style={{ margin: "0 0 .4rem" }}>Dernier calcul le {rec.revient.date.split("-").reverse().join("/")} par {rec.revient.par}.</p>}
      <form action={validerRevient} className="card">
        <input type="hidden" name="reception" value={rec.id} />
        <RevientForm lignes={lignes} fraisInit={fraisInitiaux(tenant.settings.company, rec)} remisePct={o.remisePct} eco={o.eco} />
        {ecrire && (
          <div className="row" style={{ gap: ".8rem", marginTop: ".5rem" }}>
            <label className="chk" style={{ margin: 0 }}><input type="checkbox" name="majBase" defaultChecked /><span>Reporter comme prix de revient de base des articles (calcul des prix de vente et des marges)</span></label>
            <span className="spacer" />
            <button className="btn btn-primary">{rec.revient ? "Recalculer et valider" : "Valider le calcul"}</button>
          </div>
        )}
      </form>
    </>
  );
}
