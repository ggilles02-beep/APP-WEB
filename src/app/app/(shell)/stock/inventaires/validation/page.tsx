import { redirect } from "next/navigation";

/** Ancienne rubrique « Validation des inventaires » (supprimée à la demande de GYL, 12 déc.) : la validation se fait depuis la fiche de l'inventaire. */
export default function ValidationInventaires() {
  redirect("/app/stock/inventaires");
}
