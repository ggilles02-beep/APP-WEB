import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { LANGUES } from "@/lib/i18n";
import { enregistrerLangues } from "./actions";

export default async function LanguePage({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const { tenant } = await requireManager();
  const { ok } = await searchParams;
  const s = tenant.settings;
  const users = await db.query.users.findMany({ where: eq(schema.users.tenantId, tenant.id), orderBy: asc(schema.users.name) });
  const choix = (s.company?.languesUtilisateurs ?? {}) as Record<string, string>;
  const opts = [...LANGUES.map((l) => ({ code: l.code as string, label: l.label as string })), { code: "auto", label: "Automatique (langue du navigateur)" }];
  return (
    <div className="se-page">
      <div className="row"><h1>Langue</h1></div>
      <p className="muted" style={{ margin: "-.3rem 0 .3rem", fontSize: ".84rem" }}>
        Chaque utilisateur voit le logiciel dans sa langue : celle choisie ici, ou celle de l&apos;espace s&apos;il n&apos;en a pas. « Automatique » suit la langue du navigateur de la personne. Chacun peut aussi changer sa langue en bas du menu.
      </p>
      {ok && <p className="ok">Enregistré.</p>}
      <form action={enregistrerLangues} className="card">
        <div className="se-actions" style={{ marginTop: 0 }}>
          <label htmlFor="lg-espace"><b>Langue par défaut de l&apos;espace</b></label>
          <select id="lg-espace" name="langue" defaultValue={String(s.company?.langue ?? "fr")}>
            {opts.map((o) => <option key={o.code} value={o.code}>{o.label}</option>)}
          </select>
        </div>
        <table className="list se-table" style={{ marginTop: ".6rem" }}>
          <thead><tr><th>Utilisateur</th><th>E-mail</th><th>Langue</th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td><b>{u.name}</b></td><td>{u.email}</td>
                <td>
                  <select name={`u:${u.id}`} defaultValue={choix[u.id] ?? ""} aria-label={`Langue de ${u.name}`}>
                    <option value="">Langue de l&apos;espace</option>
                    {opts.map((o) => <option key={o.code} value={o.code}>{o.label}</option>)}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="hint">Traduits pour l&apos;instant : menus, modules, accueil, barre du haut et pages de module, en anglais, espagnol et arabe (affichage de droite à gauche). Les autres écrans restent en français et seront traduits au fur et à mesure.</p>
        <div className="se-actions se-valider"><button className="btn btn-primary">Enregistrer</button></div>
      </form>
    </div>
  );
}
