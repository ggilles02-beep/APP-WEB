import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { OngletsModeles } from "../OngletsModeles";
import { EditeurEtiquettes } from "./EditeurEtiquettes";

export default async function ModelesEtiquettes() {
  const { tenant } = await requireManager();
  const p = await db.query.preferences.findFirst({ where: and(eq(schema.preferences.tenantId, tenant.id), eq(schema.preferences.userId, ""), eq(schema.preferences.cle, "etiquettes_modeles")) });
  return (
    <>
      <h1>Modèles d&apos;édition</h1>
      <OngletsModeles actif="etiquettes" />
      <EditeurEtiquettes modelesEntreprise={p?.valeur ?? []} commerce={tenant.name} />
    </>
  );
}
