import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { serveursAvecCode } from "../actions";
import { ChoixServeur } from "./ChoixServeur";

export default async function Serveur() {
  const { user, tenant } = await requireUser();
  if (!tenant.settings.modules.mobilite || tenant.metier !== "restauration") redirect("/app");
  return <ChoixServeur actuel={user.name} serveurs={await serveursAvecCode()} />;
}
