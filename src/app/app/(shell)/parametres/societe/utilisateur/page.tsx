import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { addUser, updateUser } from "../actions";

/** Fiche d'un utilisateur (création ou modification), ouverte en fenêtre depuis Utilisateurs et droits. */
export default async function FicheUtilisateur({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { user, tenant } = await requireManager();
  const { id } = await searchParams;
  const m = id ? await db.query.users.findFirst({ where: and(eq(schema.users.id, id), eq(schema.users.tenantId, tenant.id)) }) : undefined;
  const self = m?.id === user.id;
  return (
    <>
      <h1>{m ? m.name : "Nouvel utilisateur"}</h1>
      <form action={m ? updateUser : addUser} className="card" style={{ maxWidth: 680 }}>
        {m && <input type="hidden" name="id" value={m.id} />}
        <div className="grid2">
          <div className="field"><label>Nom</label><input name="name" defaultValue={m?.name} required autoFocus /></div>
          <div className="field"><label>E-mail (identifiant de connexion)</label>{m ? <input value={m.email} disabled /> : <input name="email" type="email" required />}</div>
          <div className="field">
            <label>Rôle</label>
            <select name="role" defaultValue={m?.role ?? "vendeur"} disabled={self}>
              <option value="vendeur">Utilisateur (droits selon son profil, dans Droits et autorisations)</option>
              <option value="gerant">Gérant (tous les droits)</option>
            </select>
          </div>
          <div className="field">
            <label>{m ? "Nouveau mot de passe" : "Mot de passe (8 caractères min.)"}</label>
            <input name="password" type="password" minLength={8} required={!m} placeholder={m ? "Inchangé" : ""} autoComplete="new-password" />
          </div>
        </div>
        {m && <label className="chk"><input type="checkbox" name="active" defaultChecked={m.active} disabled={self} /><span>Compte actif{self && <small>Tu ne peux pas désactiver ton propre compte.</small>}</span></label>}
        <div className="soc-actions" style={{ marginTop: "1rem" }}>
          <button className="btn btn-primary">{m ? "Enregistrer" : "Créer l'utilisateur"}</button>
          <Link className="btn" href="/app/parametres/societe/utilisateurs">Annuler</Link>
        </div>
      </form>
    </>
  );
}
