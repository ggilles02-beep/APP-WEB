import { requireManager } from "@/lib/auth";
import { saveCaisses } from "../actions";

export default async function Caisses({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const { tenant } = await requireManager();
  const { ok } = await searchParams;
  const regs = tenant.settings.registers ?? ["Caisse 1"];
  return (
    <>
      <h1>Caisses</h1>
      {ok && <p className="ok">✅ Enregistré</p>}
      <form action={saveCaisses} className="card" style={{ maxWidth: 560 }}>
        <p className="muted">
          Un nom par ligne (ex. : Comptoir, Terrasse, Tablette 2). Sur chaque appareil, on choisit sa caisse en haut de l&apos;écran
          d&apos;encaissement : elle est imprimée sur le ticket et visible dans les ventes.
        </p>
        <textarea name="registers" rows={6} defaultValue={regs.join("\n")} />
        <div style={{ marginTop: "1rem" }}><button className="btn btn-primary">Enregistrer</button></div>
      </form>
    </>
  );
}
