import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { STOCK, TYPES, naturesActives, type TypeDoc } from "@/lib/negoce";
import { enregistrerNatures } from "../../negoce/actions";
import { annoncesActives } from "@/lib/annonces";

/** Natures de pièces utilisées par l'entreprise (Paramètres › Documents, GYL 10 déc.). */
export default async function NaturesNegoce({ searchParams }: { searchParams: Promise<{ ok?: string; refus?: string }> }) {
  const { tenant, d } = await requireManager();
  const sp = await searchParams;
  const actives = naturesActives(tenant.settings.company);
  const docs = await db.query.salesDocs.findMany({ where: eq(schema.salesDocs.tenantId, tenant.id), columns: { type: true, number: true } });
  const nb = (t: string) => docs.filter((x) => x.type === t).length;
  const dernier = (t: string) => Math.max(0, ...docs.filter((x) => x.type === t).map((x) => x.number));
  return (
    <>
      <h1>Natures de pièces</h1>
      {sp.ok && <p className="ok">✅ Enregistré</p>}
      {sp.refus && <p className="error">Seul le gérant choisit les natures de pièces.</p>}
      <form action={enregistrerNatures}>
        <table className="list an-liste">
          <thead><tr><th>Active</th><th>Nature</th><th>Préfixe</th><th>Rôle</th><th>Stock</th><th className="num">Pièces</th><th className="num">Dernier n°</th></tr></thead>
          <tbody>
            {(Object.keys(TYPES) as TypeDoc[]).map((t) => (
              <tr key={t}>
                <td><input type="checkbox" name={`n_${t}`} defaultChecked={actives.includes(t)} disabled={TYPES[t].obligatoire || !d.gerant} aria-label={`Activer : ${TYPES[t].label}`} /></td>
                <td><b>{TYPES[t].label}</b></td>
                <td>{TYPES[t].prefixe}</td>
                <td className="muted">{TYPES[t].aide}</td>
                <td>{STOCK[t] === "sortie" ? "Sortie" : STOCK[t] === "entree" ? "Entrée" : "—"}</td>
                <td className="num">{nb(t)}</td>
                <td className="num">{dernier(t) ? `${TYPES[t].prefixe}${String(dernier(t)).padStart(5, "0")}` : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h2>Achat</h2>
        <table className="list an-liste">
          <thead><tr><th>Active</th><th>Nature</th><th>Préfixe</th><th>Rôle</th><th>Stock</th></tr></thead>
          <tbody>
            <tr><td><input type="checkbox" checked disabled aria-label="Commande fournisseur" /></td><td><b>Commande fournisseur</b></td><td>C</td><td className="muted">Commande passée au fournisseur.</td><td>—</td></tr>
            <tr><td><input type="checkbox" name="n_annonce" defaultChecked={annoncesActives(tenant.settings.company)} disabled={!d.gerant} aria-label="Activer : Annonce de livraison" /></td><td><b>Annonce de livraison</b></td><td>AL</td><td className="muted">Avis d&apos;expédition du fournisseur : marchandise attendue, la réception se génère depuis l&apos;annonce.</td><td>Attendu</td></tr>
            <tr><td><input type="checkbox" checked disabled aria-label="Réception" /></td><td><b>Réception</b></td><td>R</td><td className="muted">Entrée en stock de la marchandise livrée.</td><td>Entrée</td></tr>
            <tr><td><input type="checkbox" checked disabled aria-label="Facture fournisseur" /></td><td><b>Facture fournisseur</b></td><td>FF</td><td className="muted">Saisie à la ligne, ou générée depuis une ou plusieurs réceptions en affectant les quantités facturées.</td><td>—</td></tr>
            <tr><td><input type="checkbox" checked disabled aria-label="Avoir fournisseur sur stock" /></td><td><b>Avoir fournisseur sur stock</b></td><td>AFS</td><td className="muted">Marchandise retournée au fournisseur et créditée.</td><td>Sortie</td></tr>
            <tr><td><input type="checkbox" checked disabled aria-label="Avoir fournisseur financier" /></td><td><b>Avoir fournisseur financier</b></td><td>AFF</td><td className="muted">Remise ou correction de prix accordée par le fournisseur, sans retour de marchandise.</td><td>—</td></tr>
          </tbody>
        </table>
        {d.gerant && <div className="soc-actions" style={{ marginTop: "1rem" }}><button className="btn btn-primary">Enregistrer</button></div>}
      </form>
    </>
  );
}
