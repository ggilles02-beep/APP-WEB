import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { addUser, updateUser } from "../actions";
import { asc } from "drizzle-orm";
import { vendeurDe } from "@/lib/vendeurs";

/** Fiche d'un utilisateur (création ou modification), ouverte en fenêtre depuis Utilisateurs et droits. */
export default async function FicheUtilisateur({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { user, tenant } = await requireManager();
  const { id } = await searchParams;
  const m = id ? await db.query.users.findFirst({ where: and(eq(schema.users.id, id), eq(schema.users.tenantId, tenant.id)) }) : undefined;
  const self = m?.id === user.id;
  const mien = m ? await vendeurDe(tenant.id, m.id) : null;
  const libres = (await db.query.vendeurs.findMany({ where: eq(schema.vendeurs.tenantId, tenant.id), orderBy: asc(schema.vendeurs.name) })).filter((v) => !v.userId);
  return (
    <>
      <h1>{m ? m.name : "Nouvel utilisateur"}</h1>
      <form action={m ? updateUser : addUser} className="card" style={{ maxWidth: 760 }}>
        {m && <input type="hidden" name="id" value={m.id} />}
        <div className="grid2">
          <div className="field"><label>Nom</label><input name="name" defaultValue={m?.name} required autoFocus /></div>
          <div className="field"><label>E-mail (identifiant)</label>{m ? <input value={m.email} disabled /> : <input name="email" type="email" required />}</div>
          <div className="field">
            <label>Rôle</label>
            <select name="role" defaultValue={m?.role ?? "vendeur"} disabled={self}>
              <option value="vendeur">Utilisateur</option>
              <option value="gerant">Gérant (tous les droits)</option>
            </select>
          </div>
          <div className="field">
            <label>{m ? "Nouveau mot de passe" : "Mot de passe"}</label>
            <input name="password" type="password" minLength={10} required={!m} placeholder={m ? "Inchangé" : "10 caractères min."} autoComplete="new-password" />
          </div>
          <div className="field">
            <label>Code serveur (tablette)</label>
            <input name="pin" className="court" inputMode="numeric" pattern="[0-9]{4,6}" maxLength={6} placeholder={m?.pinHash ? "Défini" : "4 à 6 chiffres"} autoComplete="off" style={{ width: "8rem" }} />
          </div>
          <div className="field">
            <label>Vendeur rattaché</label>
            <select name="vendeurId" defaultValue={mien?.id ?? (m ? "" : "nouveau")}>
              <option value="">Aucun</option>
              {!m && <option value="nouveau">Nouveau vendeur (même nom)</option>}
              {m && !mien && <option value="nouveau">Nouveau vendeur (même nom)</option>}
              {mien && <option value={mien.id}>{mien.name}</option>}
              {libres.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          </div>
        </div>
        {m?.pinHash && <label className="chk"><input type="checkbox" name="pinRetirer" /><span>Retirer le code serveur</span></label>}
        {m && <label className="chk"><input type="checkbox" name="active" defaultChecked={m.active} disabled={self} /><span>Compte actif{self && <small>Tu ne peux pas désactiver ton propre compte.</small>}</span></label>}
        <div className="soc-actions" style={{ marginTop: "1rem" }}>
          <button className="btn btn-primary">{m ? "Enregistrer" : "Créer l'utilisateur"}</button>
          <Link className="btn" href="/app/parametres/societe/utilisateurs">Annuler</Link>
        </div>
      </form>
    </>
  );
}
