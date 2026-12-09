import { requireRight } from "@/lib/auth";
import { TypesPiece } from "@/components/TypesPiece";
import TraitementsCommandes from "./Commandes";
import ImportReceptions from "../import/page";
import Generation from "../generation/page";
import Revient from "../revient/Revient";

const TYPES = [
  { cle: "commandes", label: "Commandes en cours" },
  { cle: "import", label: "Import de réceptions" },
  { cle: "reassort", label: "Commandes depuis le réassort" },
  { cle: "revient", label: "Calcul du prix de revient" },
];

/** Traitements des achats (GYL, 9 déc. : import de réceptions et commandes depuis le réassort « doivent être dans traitement »). */
export default async function Traitements({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireRight("gestion");
  const { type: t0, ...reste } = await searchParams;
  const type = TYPES.some((t) => t.cle === t0) ? t0! : "commandes";
  return (
    <div className="saisie-unique">
      <TypesPiece titre="Traitements" base="/app/achats/traitements" types={TYPES} actif={type} />
      {type === "commandes" && <TraitementsCommandes searchParams={Promise.resolve(reste)} />}
      {type === "import" && <ImportReceptions searchParams={Promise.resolve(reste)} />}
      {type === "revient" && <Revient searchParams={Promise.resolve(reste)} />}
      {type === "reassort" && <Generation searchParams={Promise.resolve({ ...reste, bloc: "reassort" })} />}
    </div>
  );
}
