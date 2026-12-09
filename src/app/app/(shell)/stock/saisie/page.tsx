import { requireRight } from "@/lib/auth";
import { TypesPiece } from "@/components/TypesPiece";
import Exceptionnels from "../exceptionnels/page";
import FicheTransfert from "../transferts/fiche/page";
import Inventaires from "../inventaires/page";

const TYPES = [
  { cle: "exceptionnel", label: "Mouvement exceptionnel" },
  { cle: "transfert", label: "Transfert entre dépôts" },
  { cle: "inventaire", label: "Inventaire" },
];

/** Saisie en stock : choix du type de pièce en haut, pièce prête à saisir dessous (GYL, 9 déc.). */
export default async function SaisieStock({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireRight("gestion");
  const { type: t0, ...reste } = await searchParams;
  const type = TYPES.some((t) => t.cle === t0) ? t0! : "exceptionnel";
  const sp = Promise.resolve(reste);
  return (
    <div className="saisie-unique">
      <TypesPiece titre="Saisie en stock" base="/app/stock/saisie" types={TYPES} actif={type} />
      {type === "exceptionnel" && <Exceptionnels searchParams={Promise.resolve({ ...reste, saisie: "1" })} />}
      {type === "transfert" && <FicheTransfert searchParams={sp} />}
      {type === "inventaire" && <Inventaires searchParams={sp} />}
    </div>
  );
}
