import { ZoneAjustee } from "@/components/ZoneAjustee";
import Link from "next/link";
import { requireManager } from "@/lib/auth";
import { etablissementsFor } from "@/lib/societe";

export default async function FichierEtablissements({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { tenant } = await requireManager();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().toLowerCase();
  const { etablissements, depots } = etablissementsFor(tenant.settings);
  const rows = etablissements.filter((e) => !q || [e.code, e.name, e.city, e.siret].some((v) => (v ?? "").toLowerCase().includes(q)));
  return (
    <>
      <div className="row">
        <h1>Fichier des établissements</h1>
        <span className="spacer" />
        <Link className="btn btn-primary" href="/app/data/etablissements/fiche">+ Nouvel établissement</Link>
      </div>
      <form className="row" style={{ marginBottom: "1rem" }}>
        <input name="q" defaultValue={sp.q} placeholder="Code, nom, ville, SIRET…" aria-label="Rechercher un établissement" style={{ maxWidth: 320 }} />
        <button className="btn">Rechercher</button>
      </form>
      <ZoneAjustee>
        <table className="list">
          <thead><tr><th>Code</th><th>Nom</th><th>Adresse</th><th>Ville</th><th>SIRET</th><th>Dépôts</th></tr></thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.code} style={e.closed ? { opacity: .55 } : undefined}>
                <td><Link href={`/app/data/etablissements/fiche?code=${encodeURIComponent(e.code)}`}>{e.code}</Link></td>
                <td><Link href={`/app/data/etablissements/fiche?code=${encodeURIComponent(e.code)}`}>{e.name}</Link>{e.closed && <span className="badge" style={{ marginLeft: ".4rem" }}>Fermé</span>}</td>
                <td>{e.address}</td><td>{[e.zip, e.city].filter(Boolean).join(" ")}</td><td>{e.siret}</td>
                <td>{depots.filter((d) => d.etablissement === e.code).map((d) => d.name).join(", ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ZoneAjustee>
    </>
  );
}
