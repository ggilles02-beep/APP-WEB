import Link from "next/link";
import { requireRight } from "@/lib/auth";
import { TYPES, naturesActives, type TypeDoc } from "@/lib/negoce";

const DIRECTES: TypeDoc[] = ["devis", "proforma", "commande", "livraison", "facture", "retour", "avoir"];

/** Saisie d'une pièce de vente négoce (natures activées pour l'entreprise). */
export default async function SaisieNegoce({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const { tenant, d } = await requireRight("gestion");
  const { err } = await searchParams;
  const actives = naturesActives(tenant.settings.company);
  return (
    <>
      <h1>Saisie d&apos;une vente négoce</h1>
      <p className="muted" style={{ marginTop: "-.5rem" }}>Ventes aux professionnels, hors caisse, en prix hors taxes. Parcours : devis → commande → préparation → livraison → facture ; retours et avoirs pour corriger. Bons de préparation et factures d&apos;acompte se créent depuis la commande.</p>
      {err === "nature" && <p className="error">Cette nature de pièce n&apos;est pas activée.</p>}
      <div className="tiles">
        {DIRECTES.filter((t) => actives.includes(t)).map((t) => (
          <Link key={t} href={`/app/negoce/fiche?type=${t}`} className="tile" style={{ minHeight: 0 }}>
            <b>{TYPES[t].label}</b>
            <span className="muted">{TYPES[t].aide}</span>
          </Link>
        ))}
      </div>
      {d.gerant && <p className="muted">Choisir les natures utilisées : <Link href="/app/negoce/natures">Natures de pièces</Link>.</p>}
    </>
  );
}
