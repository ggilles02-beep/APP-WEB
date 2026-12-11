import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { caissesFor, peripheriquesFor } from "@/lib/metiers";
import { Borne } from "./Borne";

export default async function BornePage({ searchParams }: { searchParams: Promise<{ caisse?: string }> }) {
  const { tenant } = await requireUser();
  const sp = await searchParams;
  const c = caissesFor(tenant.settings).find((x) => x.code === sp.caisse) ?? caissesFor(tenant.settings).find((x) => peripheriquesFor(x).borne.type !== "aucune");
  if (!c) notFound();
  const b = peripheriquesFor(c).borne;
  return <Borne caisse={c.code} nom={b.nom || `Borne ${c.label}`} message={b.message} delai={b.delai} boutique={tenant.name} logo={tenant.settings.posLogo ? `/app/fichier/logo?v=${tenant.settings.posLogo.version}` : null} />;
}
