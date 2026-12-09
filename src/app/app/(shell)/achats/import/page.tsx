import Link from "next/link";
import { requireRight } from "@/lib/auth";
import { knownSuppliers } from "@/lib/achats";
import { CHAMPS_IMPORT } from "@/lib/import-receptions";
import { ImportReceptions } from "./ImportReceptions";

/** Création de réceptions par import d'un fichier CSV ou Excel. */
export default async function ImportReceptionsPage({ searchParams }: { searchParams: Promise<{ cible?: string }> }) {
  const cible = (await searchParams).cible === "annonce" ? "annonce" : "reception";
  const { tenant, ecrire } = await requireRight("gestion");
  return (
    <>
      <h1>{cible === "annonce" ? "Import d'annonces de livraison" : "Import de réceptions"}</h1>
      <p className="muted" style={{ marginTop: "-.5rem" }}>Crée des réceptions à partir d&apos;un fichier (bon de livraison électronique, export fournisseur…). {cible === "annonce" ? "Les annonces n'ont pas d'effet sur le stock : la réception se génère ensuite depuis chaque annonce." : "Le stock et le prix d'achat moyen sont mis à jour comme pour une réception saisie."} {cible === "annonce" ? <Link href="/app/achats/import">Importer plutôt des réceptions</Link> : <Link href="/app/achats/import?cible=annonce">Importer plutôt des annonces de livraison</Link>}</p>
      {ecrire ? <ImportReceptions champs={CHAMPS_IMPORT.map((c) => ({ ...c }))} fournisseurs={await knownSuppliers(tenant.id)} cible={cible} /> : <p className="muted">Lecture seule : ton profil ne permet pas d&apos;importer des réceptions.</p>}
    </>
  );
}
