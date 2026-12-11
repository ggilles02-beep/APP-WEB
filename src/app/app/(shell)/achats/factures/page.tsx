import { redirect } from "next/navigation";

/** Factures fournisseurs : consultées comme les autres pièces d'achat (GYL 11 déc.). */
export default async function FacturesFournisseurs({ searchParams }: { searchParams: Promise<{ statut?: string; nature?: string }> }) {
  const sp = await searchParams;
  const p = new URLSearchParams({ type: sp.nature || "facture", ...(sp.statut ? { statut: sp.statut } : {}) });
  redirect(`/app/achats/consultation?${p.toString()}`);
}
