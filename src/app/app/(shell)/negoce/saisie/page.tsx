import Link from "next/link";
import { requireRight } from "@/lib/auth";
import { TYPES, naturesActives, type TypeDoc } from "@/lib/negoce";
import { TypesPiece } from "@/components/TypesPiece";
import FicheNegoce from "../fiche/page";

const DIRECTES: TypeDoc[] = ["devis", "proforma", "commande", "livraison", "facture", "retour", "avoir", "avoir_stock"];

/** Saisie d'une vente négoce : choix de la nature de pièce en haut, pièce prête à saisir dessous (GYL, 9 déc.). */
export default async function SaisieNegoce({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant, d } = await requireRight("gestion");
  const { type: t0, err, ...reste } = await searchParams;
  const actives = DIRECTES.filter((t) => naturesActives(tenant.settings.company).includes(t));
  const type = (actives as string[]).includes(t0 ?? "") ? (t0 as TypeDoc) : actives.includes("devis") ? "devis" : actives[0];
  return (
    <div className="saisie-unique">
      <TypesPiece titre="Saisie négoce" base="/app/negoce/saisie" types={actives.map((t) => ({ cle: t, label: TYPES[t].label }))} actif={type} />
      {err === "nature" && <p className="error">Cette nature de pièce n&apos;est pas activée{d.gerant && <> (<Link href="/app/parametres/natures">Natures de pièces</Link>)</>}.</p>}
      <FicheNegoce searchParams={Promise.resolve({ ...reste, type })} />
    </div>
  );
}
