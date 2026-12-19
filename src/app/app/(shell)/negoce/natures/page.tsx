import { redirect } from "next/navigation";

/** Ancienne adresse : les natures de pièces sont dans Paramètres › Documents. */
export default function AncienneAdresse() {
  redirect("/app/parametres/natures");
}
