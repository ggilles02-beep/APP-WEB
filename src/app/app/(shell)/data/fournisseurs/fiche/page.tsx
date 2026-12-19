import { FUSEAU } from "@/lib/fuseau";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { euros } from "@/lib/money";
import { ORDER_STATUS, ref } from "@/lib/achats";
import { comptesFor, etablissementsFor, listesFor, soc } from "@/lib/societe";
import { auxDepuisCode, confFournisseur, prochainsCodesFournisseurs } from "@/lib/codes";
import { fournisseursDe } from "@/lib/tiers";
import { FournisseurForm } from "./FournisseurForm";
import { FournisseurChoisi } from "./FournisseurChoisi";
import { saveFournisseur } from "../actions";

/** Fiche fournisseur (même présentation que la fiche client) : identité, communication, conditions d'achat, commandes. */
export default async function FicheFournisseur({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant } = await requireManager();
  const sp = await searchParams;
  const all = await fournisseursDe(tenant.id);
  const f = sp.code ? all.find((x) => x.code === sp.code) : undefined;
  if (sp.code && !f) notFound();
  const staff = await db.query.users.findMany({ where: and(eq(schema.users.tenantId, tenant.id), eq(schema.users.active, true)), columns: { name: true } });
  const commandes = f ? await db.query.purchaseOrders.findMany({ where: and(eq(schema.purchaseOrders.tenantId, tenant.id), eq(schema.purchaseOrders.supplier, f.name)), orderBy: desc(schema.purchaseOrders.createdAt), limit: 20 }) : [];
  const [nb] = f ? await db.select({ n: sql<number>`count(*)::int` }).from(schema.products).where(and(eq(schema.products.tenantId, tenant.id), sql`${schema.products.profile}->>'fournisseur' = ${f.name}`)) : [{ n: 0 }];
  const recs = f ? await db.query.receptions.findMany({ where: and(eq(schema.receptions.tenantId, tenant.id), eq(schema.receptions.supplier, f.name)), columns: { lines: true } }) : [];
  const achats = recs.reduce((s, r) => s + r.lines.reduce((a, l) => a + Math.round(l.qty * (l.unitCostCents ?? 0)), 0), 0);
  const max = Math.max(0, ...all.map((x) => (/^F\d+$/.test(x.code) ? Number(x.code.slice(1)) : 0)));
  return (
    <>
      {sp.choix && sp.ok && f && <FournisseurChoisi name={f.name} />}
      <div className="row">
        <h1>{f ? f.name : "Nouveau fournisseur"}{f && <small className="muted cf-h-code"> {f.code}</small>}</h1>
        {f?.closed && <span className="badge" style={{ background: "#fee2e2", color: "#991b1b" }}>Fermé</span>}
        <span className="spacer" />
        <Link className="btn hors-fenetre" href="/app/data/fournisseurs">← Fichier fournisseurs</Link>
      </div>
      {sp.ok && <p className="ok">✅ {sp.ok}</p>}
      {f && (
        <div className="stats">
          <div className="card stat"><div className="muted">Articles</div><div className="value">{nb?.n ?? 0}</div></div>
          <div className="card stat"><div className="muted">Commandes</div><div className="value">{commandes.length}</div></div>
          <div className="card stat"><div className="muted">Achats reçus (HT)</div><div className="value">{euros(achats)}</div></div>
        </div>
      )}
      <div className="cf-page">
        <FournisseurForm
          key={JSON.stringify(f ?? null)}
          f={f ?? null}
          listes={listesFor(tenant.settings)}
          acheteurs={staff.map((u) => u.name)}
          etablissements={etablissementsFor(tenant.settings).etablissements.map((e) => ({ code: e.code, name: e.name }))}
          nextCode={f ? "" : (await prochainsCodesFournisseurs(tenant.id, tenant.settings))[0]}
          autoCode={confFournisseur(tenant.settings).auto}
          auxAuto={comptesFor(tenant.settings).auxAuto}
          nextAux={f ? "" : auxDepuisCode(tenant.settings, "fournisseur", (await prochainsCodesFournisseurs(tenant.id, tenant.settings))[0])}
          delaiPaiementDefaut={String(soc(tenant.settings, "delais", "delaiFournisseur") ?? 30)}
          choix={!!sp.choix}
          action={saveFournisseur}
        />
        {f && (
          <div>
            <h2 style={{ marginTop: 0 }}>Dernières commandes</h2>
            <table className="list">
              <thead><tr><th>N°</th><th>Date</th><th>Statut</th><th className="num">Montant HT</th></tr></thead>
              <tbody>
                {commandes.map((o) => (
                  <tr key={o.id}>
                    <td><Link href={`/app/stock/commandes/fiche?id=${o.id}`}>{ref("C", o.number)}</Link></td>
                    <td>{o.createdAt.toLocaleDateString("fr-FR", { timeZone: FUSEAU })}</td>
                    <td>{ORDER_STATUS[o.status]?.label}</td>
                    <td className="num">{euros(o.lines.reduce((s, l) => s + Math.round(l.qty * (l.unitCostCents ?? 0)), 0))}</td>
                  </tr>
                ))}
                {!commandes.length && <tr><td colSpan={4} className="muted">Aucune commande.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
