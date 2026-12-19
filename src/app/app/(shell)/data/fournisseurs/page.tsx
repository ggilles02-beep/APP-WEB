import { ZoneAjustee } from "@/components/ZoneAjustee";
import Link from "next/link";
import { requireManager } from "@/lib/auth";
import { fournisseursDe } from "@/lib/tiers";

export default async function FichierFournisseurs({ searchParams }: { searchParams: Promise<{ q?: string; fermes?: string }> }) {
  const { tenant } = await requireManager();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().toLowerCase();
  const all = await fournisseursDe(tenant.id);
  const rows = all
    .filter((f) => sp.fermes || !f.closed)
    .filter((f) => !q || [f.code, f.name, f.contact, f.email, f.phone, f.profile?.city].some((v) => (v ?? "").toLowerCase().includes(q)))
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
  return (
    <>
      <div className="row">
        <h1>Fichier fournisseurs</h1>
        <span className="spacer" />
        <Link className="btn btn-primary" href="/app/data/fournisseurs/fiche">+ Nouveau fournisseur</Link>
      </div>
      <form data-filtres className="row" style={{ marginBottom: "1rem", flexWrap: "wrap" }}>
        <input name="q" defaultValue={sp.q} placeholder="Code, nom, contact, ville…" aria-label="Rechercher un fournisseur" style={{ maxWidth: 320 }} />
        <label className="chk" style={{ margin: 0 }}><input type="checkbox" name="fermes" value="1" defaultChecked={!!sp.fermes} /><span>Afficher les fournisseurs fermés</span></label>
        <span className="muted">{rows.length} / {all.length} fournisseur(s)</span>
      </form>
      <ZoneAjustee>
        <table className="list">
          <thead><tr><th>Code</th><th>Aux.</th><th>Raison sociale</th><th>Contact</th><th>Téléphone</th><th>E-mail</th><th>Ville</th><th className="num">Délai (j)</th></tr></thead>
          <tbody>
            {rows.map((f) => (
              <tr key={f.code} style={f.closed ? { opacity: .55 } : undefined}>
                <td><Link href={`/app/data/fournisseurs/fiche?code=${encodeURIComponent(f.code)}`}>{f.code}</Link></td>
                <td className="muted">{f.profile?.codeAux ?? ""}</td>
                <td><Link href={`/app/data/fournisseurs/fiche?code=${encodeURIComponent(f.code)}`}>{f.name}</Link>{f.closed && <span className="badge" style={{ marginLeft: ".4rem" }}>Fermé</span>}</td>
                <td>{f.contact}</td><td>{f.phone}</td><td>{f.email}</td><td>{f.profile?.city ?? ""}</td>
                <td className="num">{f.delai ?? ""}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={8} className="muted">Aucun fournisseur.</td></tr>}
          </tbody>
        </table>
      </ZoneAjustee>
    </>
  );
}
