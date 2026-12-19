import { redirect } from "next/navigation";

/** Gestion › Vente détail › Promotions › Saisir une promotion (GYL 11 déc.) : ouvre la fiche vierge. */
export default function SaisiePromotion() {
  redirect("/app/ventes/promotions/fiche");
}
