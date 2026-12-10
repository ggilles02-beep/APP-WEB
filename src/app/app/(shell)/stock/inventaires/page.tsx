import { ZoneAjustee } from "@/components/ZoneAjustee";
import Link from "next/link";
import { asc, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { INV_STATUS, ref } from "@/lib/achats";
import { creerInventaire } from "../achats-actions";
import { dimOptions } from "@/lib/dimfiltre";
import { DimSelects } from "@/components/DimSelects";
import { fournisseursDe } from "@/lib/tiers";

export default async function Inventaires({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { tenant } = await requireRight("gestion");
  const sp = await searchParams;
  const [rows, cats, prods] = await Promise.all([
    db.query.inventories.findMany({ where: eq(schema.inventories.tenantId, tenant.id), orderBy: desc(schema.inventories.number) }),
    db.query.categories.findMany({ where: eq(schema.categories.tenantId, tenant.id), orderBy: asc(schema.categories.position) }),
    db.query.products.findMany({ where: eq(schema.products.tenantId, tenant.id), columns: { profile: true } }),
  ]);
  // Valeurs proposées : celles des fiches articles (et le fichier fournisseurs).
  const valeurs = (k: string) => [...new Set(prods.map((p) => (p.profile as Record<string, unknown>)[k]).filter((v): v is string => typeof v === "string" && !!v.trim()).map((v) => v.trim()))];
  const fournisseurs = [...new Set([...(await fournisseursDe(tenant.id)).map((x) => x.name), ...valeurs("fournisseur")])].sort((a, b) => a.localeCompare(b, "fr"));
  const familles = valeurs("famille").sort((a, b) => a.localeCompare(b, "fr"));
  return (
    <>
      <h1>Inventaires</h1>
      {sp.ok === "abandon" && <p className="ok">Inventaire abandonné : aucun stock n&apos;a été modifié.</p>}
      {sp.err === "vide" && <p className="error">Aucun article suivi en stock pour cet inventaire.</p>}
      <form action={creerInventaire} className="card row filtres inv-creer">
        <div className="field"><label htmlFor="type">Inventaire</label>
          <select id="type" name="type" defaultValue="tournant"><option value="tournant">Tournant (une partie)</option><option value="total">Total (tous les articles)</option></select>
        </div>
        <div className="field"><label htmlFor="label">Libellé</label><input id="label" name="label" placeholder="Ex. Rayon chaussures" style={{ width: "11rem" }} /></div>
        <div className="field">
          <label htmlFor="categoryId">Articles</label>
          <select id="categoryId" name="categoryId" defaultValue="">
            <option value="">Toutes les catégories</option>
            {cats.map((c) => <option key={c.id} value={c.id}>Catégorie : {c.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="fournisseur">Fournisseur</label>
          <select id="fournisseur" name="fournisseur" defaultValue="">
            <option value="">Tous les fournisseurs</option>
            {fournisseurs.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="famille">Famille</label>
          <select id="famille" name="famille" defaultValue="">
            <option value="">Toutes les familles</option>
            {familles.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        </div>
        <DimSelects opts={dimOptions(tenant.settings, tenant.metier)} values={{}} idPrefix="inv" />
        <button className="btn btn-primary">Créer la liste</button>
      </form>
      <ZoneAjustee>
        <table className="list">
          <thead><tr><th>N°</th><th>Type</th><th>Libellé</th><th>Stock bloqué le</th><th className="num">Articles</th><th className="num">Comptés</th><th className="num">Avec écart</th><th>Statut</th></tr></thead>
          <tbody>
            {rows.map((i) => {
              const counted = i.lines.filter((l) => l.counted !== null);
              const st = INV_STATUS[i.status] ?? INV_STATUS.en_cours;
              return (
                <tr key={i.id}>
                  <td><Link href={`/app/stock/inventaires/fiche?id=${i.id}`}>{ref("I", i.number)}</Link></td>
                  <td>{i.type === "total" ? "Total" : "Tournant"}</td>
                  <td>{i.label}</td>
                  <td>{i.createdAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })} · {i.createdBy}</td>
                  <td className="num">{i.lines.length}</td>
                  <td className="num">{counted.length}</td>
                  <td className="num">{counted.filter((l) => l.counted !== l.expected).length}</td>
                  <td><span className="badge" style={{ background: st.bg, color: st.color }}>{st.label}</span>{i.validatedAt && <small className="muted"> le {i.validatedAt.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}</small>}</td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={8} className="muted">Aucun inventaire.</td></tr>}
          </tbody>
        </table>
      </ZoneAjustee>
    </>
  );
}
