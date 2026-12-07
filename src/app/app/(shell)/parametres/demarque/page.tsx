import { requireManager } from "@/lib/auth";
import { DEFAULT_MARKDOWN } from "@/lib/metiers";
import { saveDemarque } from "../actions";

export default async function Demarque({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const { tenant } = await requireManager();
  const { ok } = await searchParams;
  const reasons = tenant.settings.markdownReasons ?? DEFAULT_MARKDOWN;
  return (
    <>
      <h1>Motifs de démarque</h1>
      {ok && <p className="ok">✅ Enregistré</p>}
      <form action={saveDemarque} className="card" style={{ maxWidth: 560 }}>
        <p className="muted">Un motif par ligne. Ils sont proposés lors d&apos;une sortie de stock (casse, perte, vol…).</p>
        <textarea name="reasons" rows={8} defaultValue={reasons.join("\n")} />
        <div style={{ marginTop: "1rem" }}><button className="btn btn-primary">Enregistrer</button></div>
      </form>
    </>
  );
}
