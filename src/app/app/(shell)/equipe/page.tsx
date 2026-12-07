import { revalidatePath } from "next/cache";
import { and, asc, eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { logEvent } from "@/lib/events";

async function addMember(form: FormData) {
  "use server";
  const { user, tenant } = await requireManager();
  const email = String(form.get("email") ?? "").toLowerCase().trim();
  const password = String(form.get("password") ?? "");
  const name = String(form.get("name") ?? "").trim();
  if (!email || !name || password.length < 8) return;
  const exists = await db.query.users.findFirst({ where: eq(schema.users.email, email) });
  if (exists) return;
  await db.insert(schema.users).values({
    tenantId: tenant.id,
    email,
    name,
    passwordHash: await bcrypt.hash(password, 10),
    role: form.get("role") === "gerant" ? "gerant" : "vendeur",
  });
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "equipe", message: `Utilisateur créé : ${name}` });
  revalidatePath("/app/equipe");
}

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
                {m.id !== user.id && (
                  <form action={toggleMember}>
                    <input type="hidden" name="id" value={m.id} />
                    <button className="btn">{m.active ? "Désactiver" : "Réactiver"}</button>
                  </form>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <form action={addMember} className="card">
        <h2 style={{ marginTop: 0 }}>Ajouter un membre</h2>
        <div className="grid2">
          <div className="field"><label>Nom</label><input name="name" required /></div>
          <div className="field"><label>E-mail</label><input name="email" type="email" required /></div>
          <div className="field"><label>Mot de passe (8 caractères min.)</label><input name="password" type="password" minLength={8} required /></div>
          <div className="field">
            <label>Rôle</label>
            <select name="role"><option value="vendeur">Vendeur (caisse uniquement)</option><option value="gerant">Gérant (accès complet)</option></select>
          </div>
        </div>
        <button className="btn btn-primary">Ajouter</button>
      </form>
    </>
  );
}
