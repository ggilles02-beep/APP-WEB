import { requireRight } from "@/lib/auth";
import { TypesPiece } from "@/components/TypesPiece";
import { annoncesActives } from "@/lib/annonces";
import FicheCommande from "../../stock/commandes/fiche/page";
import FicheReception from "../../stock/receptions/fiche/page";
import FicheAnnonce from "../annonces/fiche/page";
import FicheFacture from "../factures/fiche/page";
import Generation from "../generation/page";

const TYPES = [
  { cle: "annonce", label: "Annonce de livraison" },
  { cle: "commande", label: "Commande fournisseur" },
  { cle: "reception", label: "Réception" },
  { cle: "facture", label: "Facture fournisseur" },
  { cle: "retour", label: "Retour fournisseur" },
  { cle: "avoir_stock", label: "Avoir fournisseur sur stock" },
  { cle: "avoir", label: "Avoir fournisseur financier" },
];

/** Saisie d'un achat : choix du type de pièce en haut, pièce prête à saisir dessous (GYL, 9 déc.). */
export default async function SaisieAchat({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant } = await requireRight("gestion");
  const { type: t0, ...reste } = await searchParams;
  const annonces = annoncesActives(tenant.settings.company);
  const types = TYPES.filter((t) => t.cle !== "annonce" || annonces);
  const type = types.some((t) => t.cle === t0) ? t0! : types[0].cle; // GYL 11 déc. : annonce en premier et par défaut
  const sp = Promise.resolve(reste);
  return (
    <div className="saisie-unique">
      <TypesPiece titre="Saisie d'un achat" base="/app/achats/saisie" types={types} actif={type} />
      {type === "commande" && <FicheCommande searchParams={sp} />}
      {type === "reception" && <FicheReception searchParams={sp} />}
      {type === "annonce" && <FicheAnnonce searchParams={sp} />}
      {type === "facture" && (
        <>
          <FicheFacture searchParams={sp} />
          <Generation searchParams={Promise.resolve({ ...reste, bloc: "receptions" })} />
        </>
      )}
      {(type === "retour" || type === "avoir_stock" || type === "avoir") && <FicheFacture searchParams={Promise.resolve({ ...reste, nature: type })} />}
    </div>
  );
}
