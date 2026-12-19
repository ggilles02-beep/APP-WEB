import { FUSEAU } from "@/lib/fuseau";
import { pool } from "@/db";
import { requireUser } from "@/lib/auth";
import { socBool } from "@/lib/societe";
import { estFrontOffice } from "@/lib/poste";
import { AIDE_MAX_CARACTERES, AIDE_MAX_MESSAGES, AIDE_QUOTA_JOUR, consignes, planMenu } from "@/lib/aide";

type Msg = { role: "user" | "assistant"; content: string };
const rep = (message: string, status = 200) => Response.json({ message }, { status });

/** Question à la fourmi : aide à l'utilisation, lecture seule, limitée par utilisateur et par jour. */
export async function POST(req: Request) {
  const { user, tenant, d } = await requireUser();
  const cle = process.env.ANTHROPIC_API_KEY;
  if (!cle) return rep("La fourmi n'est pas encore activée : la clé d'API n'est pas configurée sur le serveur (variable ANTHROPIC_API_KEY).", 503);
  if (!socBool(tenant.settings, "preferences", "aideFourmi")) return rep("La fourmi est désactivée par le gérant (Administration).", 403);
  let corps: { messages?: Msg[] };
  try { corps = await req.json(); } catch { return rep("Demande illisible.", 400); }
  const messages = (corps.messages ?? [])
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .slice(-AIDE_MAX_MESSAGES)
    .map((m) => ({ role: m.role, content: m.content.slice(0, AIDE_MAX_CARACTERES) }));
  if (!messages.length || messages[messages.length - 1].role !== "user") return rep("Pose ta question.", 400);

  // Quota du jour (par utilisateur) : comptage en base, il survit au redémarrage.
  const jour = new Date().toLocaleDateString("sv-SE", { timeZone: FUSEAU });
  const q = await pool.query<{ n: number }>(
    `insert into preferences (tenant_id, user_id, cle, valeur) values ($1, $2, $3, '{"n":1}'::jsonb)
     on conflict (tenant_id, user_id, cle) do update set valeur = jsonb_build_object('n', coalesce((preferences.valeur->>'n')::int, 0) + 1), updated_at = now()
     returning (valeur->>'n')::int as n`,
    [tenant.id, user.id, `aide-quota:${jour}`],
  );
  if ((q.rows[0]?.n ?? 1) > AIDE_QUOTA_JOUR) return rep(`Tu as posé ${AIDE_QUOTA_JOUR} questions aujourd'hui : c'est la limite journalière. Reviens demain.`, 429);

  const plan = planMenu(tenant.metier, tenant.settings, d, await estFrontOffice(tenant.settings));
  try {
    const r = await fetch(`${process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com"}/v1/messages`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": cle, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: process.env.AIDE_MODELE || "claude-sonnet-5-5", max_tokens: 700, system: consignes(plan, tenant.name, user.name), messages }),
      signal: AbortSignal.timeout(45000),
    });
    if (!r.ok) return rep("La fourmi n'a pas pu répondre pour le moment. Réessaie dans un instant.", 502);
    const j = (await r.json()) as { content?: { type: string; text?: string }[] };
    const texte = (j.content ?? []).filter((c) => c.type === "text").map((c) => c.text).join("\n").trim();
    return rep(texte || "Je n'ai pas de réponse à te donner.");
  } catch {
    return rep("La fourmi a besoin d'internet : la connexion est indisponible pour le moment.", 503);
  }
}
