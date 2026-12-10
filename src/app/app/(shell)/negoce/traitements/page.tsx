import { redirect } from "next/navigation";

/** Rubrique retirée (GYL 10 déc.) : les changements de statut se font depuis la fiche de chaque pièce. */
export default function AncienneAdresse() {
  redirect("/app/negoce/consultation");
}
