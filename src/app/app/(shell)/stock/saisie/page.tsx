import { redirect } from "next/navigation";

/** Rubrique retirée (GYL 10 déc.) : doublon des Mouvements exceptionnels, des Transferts et des Inventaires. */
export default async function AncienneAdresse({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const { type } = await searchParams;
  redirect(type === "transfert" ? "/app/stock/transferts/fiche" : type === "inventaire" ? "/app/stock/inventaires" : "/app/stock/exceptionnels");
}
