import Link from "next/link";
import { redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { ACTIONS, ACTIONS_OUI_PAR_DEFAUT, NIVEAUX, catalogue, profilsFor } from "@/lib/droits";
import { GrilleDroits } from "./GrilleDroits";
import { affecterProfils, enregistrerProfil, nouveauProfil, supprimerProfil } from "./actions";

const ERR: Record<string, string> = {
  nom: "Donne un nom au nouveau profil.",
  utilise: "Ce profil est attribué à des utilisateurs : change-leur de profil avant de le supprimer.",
  vendeur: "Le profil Vendeur sert de profil par défaut : il ne peut pas être supprimé.",
};

export default async function DroitsPage({ searchParams }: { searchParams: Promise<{ profil?: string; ok?: string; err?: string }> }) {
  const { user, tenant } = await requireUser();
  if (user.role !== "gerant") redirect("/app?refus=1");
  const sp = await searchParams;
  const s = tenant.settings;
  const profils = profilsFor(s);
  const p = profils.find((x) => x.code === sp.profil) ?? profils.find((x) => x.code === "VENDEUR") ?? profils[0];
  const cat = catalogue(tenant.metier, s).map(({ module: m, items }) => ({ key: m.key, label: m.label, items }));
  const users = await db.query.users.findMany({ where: eq(schema.users.tenantId, tenant.id), orderBy: asc(schema.users.name) });
  const affect = (s.company?.profilsUtilisateurs ?? {}) as Record<string, string>;
  const lecture = p.code === "GERANT";
  const nb = (code: string) => users.filter((u) => u.role !== "gerant" && (affect[u.id] ?? "VENDEUR") === code).length;

  return (
    <div className="se-page dr-page">
      <div className="row"><h1>Droits et autorisations</h1></div>
      <p className="muted" style={{ margin: "-.3rem 0 .3rem", fontSize: ".84rem" }}>
        Chaque utilisateur a un profil. Le profil donne un niveau par module, que chaque rubrique peut changer : <b>Aucun</b> (rubrique masquée, page refusée), <b>Voir</b> (consultation seule), <b>Modifier</b> (créer et modifier), <b>Tout</b> (y compris supprimer). Le gérant a toujours tous les droits.
      </p>
      {sp.ok && <p className="ok">Enregistré.</p>}
      {sp.err && ERR[sp.err] && <p className="error">{ERR[sp.err]}</p>}

      <section className="card">
        <h2 className="se-h">Profils</h2>
        <div className="dr-profils">
          {profils.map((x) => (
            <Link key={x.code} href={`?profil=${encodeURIComponent(x.code)}`} className={`dr-profil${x.code === p.code ? " on" : ""}`}>
              {x.label} <small>{x.code === "GERANT" ? "tous les droits" : `${nb(x.code)} utilisateur${nb(x.code) > 1 ? "s" : ""}`}</small>
            </Link>
          ))}
          <form action={nouveauProfil} className="dr-nouveau">
            <input name="label" placeholder="Nouveau profil" aria-label="Nom du nouveau profil" />
            <select name="depuis" aria-label="Copier les droits de" defaultValue={p.code === "GERANT" ? "VENDEUR" : p.code}>
              {profils.map((x) => <option key={x.code} value={x.code}>à partir de : {x.label}</option>)}
            </select>
            <button className="btn">+ Créer</button>
          </form>
        </div>
      </section>

      <form action={enregistrerProfil} className="card" key={p.code}>
        <input type="hidden" name="code" value={p.code} />
        <div className="se-actions" style={{ marginTop: 0 }}>
          <h2 className="se-h" style={{ margin: 0 }}>Profil</h2>
          <input name="label" defaultValue={p.label} disabled={lecture} aria-label="Nom du profil" style={{ maxWidth: 260 }} />
          {lecture && <span className="muted">Le profil Gérant ne se modifie pas.</span>}
        </div>
        <div className="dr-cols">
          <div>
            <h3 className="se-sub">Modules et rubriques</h3>
            <GrilleDroits mods={cat} modules={p.modules} rubriques={p.rubriques} lecture={lecture} />
            <p className="hint">Clique sur un module pour régler ses rubriques une à une. Les niveaux : {NIVEAUX.map((n) => `${n.label} = ${n.aide.toLowerCase()}`).join(" ; ")}.</p>
          </div>
          <div>
            <h3 className="se-sub">Actions sensibles</h3>
            {ACTIONS.map((a) => (
              <label key={a.key} className="chk se-chk"><input type="checkbox" name={`a:${a.key}`} defaultChecked={(p.actions[a.key] ?? ACTIONS_OUI_PAR_DEFAUT[a.key]) === true} disabled={lecture} /><span>{a.label}</span></label>
            ))}
            <label className="dr-remise">Remise maximale
              <input name="remiseMax" inputMode="decimal" defaultValue={p.remiseMax} disabled={lecture} aria-label="Remise maximale en pourcentage" /> %
            </label>
          </div>
        </div>
        {!lecture && (
          <div className="se-actions se-valider">
            <button className="btn btn-primary">Enregistrer le profil</button>
          </div>
        )}
      </form>
      {!lecture && p.code !== "VENDEUR" && (
        <form action={supprimerProfil} className="dr-suppr">
          <input type="hidden" name="code" value={p.code} />
          <button className="btn btn-danger">Supprimer le profil « {p.label} »</button>
        </form>
      )}

      <form action={affecterProfils} className="card" id="utilisateurs">
        <h2 className="se-h">Profil de chaque utilisateur</h2>
        <table className="list se-table">
          <thead><tr><th>Utilisateur</th><th>E-mail</th><th>Profil</th><th>État</th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td><b>{u.name}</b></td>
                <td>{u.email}</td>
                <td>
                  {u.role === "gerant" ? <span className="muted">Gérant (tous les droits)</span> : (
                    <select name={`u:${u.id}`} defaultValue={profils.some((x) => x.code === affect[u.id]) ? affect[u.id] : "VENDEUR"} aria-label={`Profil de ${u.name}`}>
                      {profils.filter((x) => x.code !== "GERANT").map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}
                    </select>
                  )}
                </td>
                <td>{u.active ? "Actif" : "Désactivé"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="hint">Pour des droits propres à une personne, crée un profil à son nom (à partir d&apos;un profil existant) et attribue-le-lui. Les comptes se créent dans <Link href="/app/parametres/societe/utilisateurs">Utilisateurs</Link>.</p>
        <div className="se-actions se-valider"><button className="btn btn-primary">Enregistrer les profils des utilisateurs</button></div>
      </form>
    </div>
  );
}
