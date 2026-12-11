import { requireManager } from "@/lib/auth";
import { emetteurDe, exemple, modeleChoisi, natureDoc, reglagesDocs, type NatureDoc } from "@/lib/documents";
import { DocEditeur } from "./DocEditeur";

export default async function ModeleDocument({ searchParams }: { searchParams: Promise<{ id?: string; nature?: string; ok?: string }> }) {
  const { tenant } = await requireManager();
  const sp = await searchParams;
  const nature = (natureDoc(sp.nature ?? "")?.key ?? "facture") as NatureDoc;
  const r = reglagesDocs(tenant.settings.company);
  const m = modeleChoisi(r, nature, sp.id);
  const { emetteur, logoUrl } = emetteurDe(tenant);
  return (
    <DocEditeur
      modele={m}
      natureLabel={natureDoc(nature)!.label}
      estDefaut={(r.defauts[nature] ?? `std-${nature}`) === m.id}
      data={exemple(nature, emetteur)}
      logoUrl={logoUrl}
      ok={!!sp.ok}
    />
  );
}
