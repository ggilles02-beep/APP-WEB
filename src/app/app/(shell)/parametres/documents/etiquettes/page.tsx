import { redirect } from "next/navigation";

/** Ancienne adresse : les modèles d'étiquettes ont leur rubrique dans Paramètres › Documents. */
export default function AncienneAdresse() {
  redirect("/app/parametres/etiquettes");
}
