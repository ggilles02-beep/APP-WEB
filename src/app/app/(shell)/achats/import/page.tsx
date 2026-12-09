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
      {ecrire ? <ImportReceptions champs={CHAMPS_IMPORT.map((c) => ({ ...c }))} fournisseurs={await knownSuppliers(tenant.id)} cible={cible} /> : <p className="muted">Lecture seule : ton profil ne permet pas d&apos;importer des réceptions.</p>}
    </>
  );
}
