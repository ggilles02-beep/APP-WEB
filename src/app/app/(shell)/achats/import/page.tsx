import { requireRight } from "@/lib/auth";
import { knownSuppliers } from "@/lib/achats";
import { CHAMPS_IMPORT } from "@/lib/import-receptions";
import { ImportReceptions } from "./ImportReceptions";

/** Création de réceptions par import d'un fichier CSV ou Excel. */
export default async function ImportReceptionsPage() {
  const { tenant, ecrire } = await requireRight("gestion");
  return (
    <>
      <h1>Import de réceptions</h1>
      <p className="muted" style={{ marginTop: "-.5rem" }}>Crée des réceptions à partir d&apos;un fichier (bon de livraison électronique, export fournisseur…). Le stock et le prix d&apos;achat moyen sont mis à jour comme pour une réception saisie.</p>
      {ecrire ? <ImportReceptions champs={CHAMPS_IMPORT.map((c) => ({ ...c }))} fournisseurs={await knownSuppliers(tenant.id)} /> : <p className="muted">Lecture seule : ton profil ne permet pas d&apos;importer des réceptions.</p>}
    </>
  );
}
