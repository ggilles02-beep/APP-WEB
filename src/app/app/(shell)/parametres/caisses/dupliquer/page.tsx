import { requireManager } from "@/lib/auth";
import { caissesFor } from "@/lib/metiers";
import { etablissementsFor } from "@/lib/societe";
import { etablissementDeCaisse } from "@/lib/depots-caisse";
import { DuplicationCaisse } from "./DuplicationCaisse";

/** Dupliquer le paramétrage d'une caisse sur d'autres caisses (GYL 11 déc.). */
export default async function DupliquerCaisse({ searchParams }: { searchParams: Promise<{ source?: string; ok?: string; err?: string }> }) {
  const { tenant } = await requireManager();
  const sp = await searchParams;
  const s = tenant.settings;
  const { etablissements } = etablissementsFor(s);
  const caisses = caissesFor(s).map((c) => ({
    code: c.code, label: c.label, ecran: c.prefs.ownLayout ? "Propre" : "Commune",
    etab: etablissements.find((e) => e.code === etablissementDeCaisse(s, c))?.name ?? "",
  }));
  const source = caisses.some((c) => c.code === sp.source) ? sp.source! : caisses[0]?.code ?? "";
  return (
    <>
      <h1>Dupliquer le paramétrage d&apos;une caisse</h1>
      {sp.ok && <p className="ok">Paramétrage copié sur {sp.ok} caisse{Number(sp.ok) > 1 ? "s" : ""}.</p>}
      {sp.err && <p className="error">Choisis au moins une partie et une caisse cible, puis confirme.</p>}
      <DuplicationCaisse key={`${source}-${sp.ok ?? ""}`} caisses={caisses} source={source} />
    </>
  );
}
