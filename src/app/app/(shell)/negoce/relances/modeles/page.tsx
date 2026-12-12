import { redirect } from "next/navigation";

/** Les modèles de courrier de relance se règlent dans Administration (GYL 12 déc.). */
export default function ModelesRelance() {
  redirect("/app/parametres/societe/relances");
}
