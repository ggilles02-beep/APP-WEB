import { ZoneAjustee } from "@/components/ZoneAjustee";
import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";

/** Fichier des commerciaux : les vendeurs. Un utilisateur (personne qui se connecte) peut y être rattaché, ce n'est pas obligatoire. */
export default async function FichierCommerciaux({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { tenant } = await requireManager();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().toLowerCase();
  const [rows, users] = await Promise.all([
    db.query.vendeurs.findMany({ where: eq(schema.vendeurs.tenantId, tenant.id), orderBy: asc(schema.vendeurs.name) }),
    db.query.users.findMany({ where: eq(schema.users.tenantId, tenant.id), columns: { id: true, name: true, email: true } }),
  ]);
  const uNom = new Map(users.map((u) => [u.id, u]));
  const liste = rows.filter((v) => !q || [v.name, v.code, uNom.get(v.userId ?? "")?.name ?? ""].some((x) => x.toLowerCase().includes(q)));
  return (
    <>
      <div className="row">
        <h1>Fichier des commerciaux</h1>
        <span className="spacer" />
        <Link className="btn btn-primary" href="/app/data/commerciaux/fiche">+ Nouveau commercial</Link>
      </div>
      <form data-filtres className="row" style={{ marginBottom: "1rem" }}>
        <input name="q" defaultValue={sp.q} placeholder="Nom, code, utilisateur…" aria-label="Rechercher un commercial" style={{ maxWidth: 320 }} />
      </form>
      <ZoneAjustee>
        <table className="list">
          <thead><tr><th>Code</th><th>Nom</th><th>Utilisateur rattaché</th><th>Statut</th></tr></thead>
          <tbody>
            {liste.map((v) => {
              const u = v.userId ? uNom.get(v.userId) : null;
              return (
                <tr key={v.id} style={v.active ? undefined : { opacity: .55 }}>
                  <td><Link href={`/app/data/commerciaux/fiche?id=${v.id}`}>{v.code || "—"}</Link></td>
                  <td><Link href={`/app/data/commerciaux/fiche?id=${v.id}`}>{v.name}</Link></td>
                  <td>{u ? `${u.name} (${u.email})` : <span className="muted">Aucun</span>}</td>
                  <td>{v.active ? "Actif" : "Inactif"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </ZoneAjustee>
    </>
  );
}
