import { requireManager } from "@/lib/auth";
import { DEFAULT_ENTREES, DEFAULT_MARKDOWN } from "@/lib/metiers";
import { saveDemarque } from "../actions";

/** Motifs proposés à la saisie d'un mouvement exceptionnel : un jeu pour les sorties, un pour les entrées. */
export default async function Demarque({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const { tenant } = await requireManager();
  const { ok } = await searchParams;
  const reasons = tenant.settings.markdownReasons ?? DEFAULT_MARKDOWN;
  const entrees = tenant.settings.entryReasons ?? DEFAULT_ENTREES;
  return (
    <>
      <h1>Motifs de mouvements</h1>
      {ok && <p className="ok">✅ Enregistré</p>}
      <form action={saveDemarque} className="card" style={{ maxWidth: 820 }}>
        <div className="grid2">
          <div className="field"><label htmlFor="reasons">Motifs de sortie (casse, démarque, don…)</label><textarea id="reasons" name="reasons" rows={9} defaultValue={reasons.join("\n")} /></div>
          <div className="field"><label htmlFor="entrees">Motifs d&apos;entrée (retour, correction…)</label><textarea id="entrees" name="entrees" rows={9} defaultValue={entrees.join("\n")} /></div>
        </div>
        <div style={{ marginTop: "1rem" }}><button className="btn btn-primary">Enregistrer</button></div>
      </form>
    </>
  );
}
