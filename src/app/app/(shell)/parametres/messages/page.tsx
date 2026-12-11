import { requireManager } from "@/lib/auth";
import { saveMessages } from "../actions";

export default async function Messages({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const { tenant } = await requireManager();
  const { ok } = await searchParams;
  const m = tenant.settings.dailyMessage ?? { text: "", active: false };
  return (
    <>
      <h1>Messages du jour</h1>
      {ok && <p className="ok">✅ Enregistré</p>}
      <form action={saveMessages} className="card" style={{ maxWidth: 640 }}>
        <div className="field">
          <label htmlFor="text">Message</label>
          <textarea id="text" name="text" rows={3} maxLength={300} defaultValue={m.text} />
        </div>
        <label className="chk"><input type="checkbox" name="active" defaultChecked={m.active} /><span>Afficher le message sur les caisses</span></label>
        <div style={{ marginTop: "1rem" }}><button className="btn btn-primary">Enregistrer</button></div>
      </form>
    </>
  );
}
