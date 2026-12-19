import { ZoneAjustee } from "@/components/ZoneAjustee";
import Link from "next/link";
import { revalidatePath } from "next/cache";
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { logEvent } from "@/lib/events";

async function toggleMember(form: FormData) {
  "use server";
  const { user, tenant } = await requireManager();
  const id = String(form.get("id"));
  if (id === user.id) return;
  const target = await db.query.users.findFirst({
    where: and(eq(schema.users.id, id), eq(schema.users.tenantId, tenant.id)),
  });
  if (!target) return;
  await db.update(schema.users).set({ active: !target.active }).where(eq(schema.users.id, id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "equipe", message: `Utilisateur ${target.active ? "désactivé" : "réactivé"} : ${target.name}` });
  revalidatePath("/app/equipe");
}

export default async function EquipePage() {
  const { user, tenant } = await requireManager();
  const members = await db.query.users.findMany({
    where: eq(schema.users.tenantId, tenant.id),
    orderBy: asc(schema.users.name),
  });
  return (
    <>
      <h1>Équipe</h1>
      <ZoneAjustee>
        <table className="list" style={{ marginBottom: "1.5rem" }}>
          <thead><tr><th>Nom</th><th>E-mail</th><th>Rôle</th><th>Statut</th><th></th></tr></thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.id}>
                <td>{m.name}</td>
                <td>{m.email}</td>
                <td>{m.role === "gerant" ? "Gérant" : "Vendeur"}</td>
                <td>{m.active ? "Actif" : "Désactivé"}</td>
                <td className="num">
                  <Link className="btn" href={`/app/parametres/societe/utilisateur?id=${m.id}`} style={{ marginRight: ".4rem" }}>Modifier</Link>
                  {m.id !== user.id && (
                    <form action={toggleMember} style={{ display: "inline" }}>
                      <input type="hidden" name="id" value={m.id} />
                      <button className="btn">{m.active ? "Désactiver" : "Réactiver"}</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ZoneAjustee>
      <Link className="btn btn-primary" href="/app/parametres/societe/utilisateur">+ Ajouter un membre</Link>
      <p className="muted" style={{ marginTop: ".8rem" }}>Les droits se règlent par profil dans <Link href="/app/parametres/societe/droits">Paramètres › Administration › Droits et autorisations</Link>.</p>
    </>
  );
}
