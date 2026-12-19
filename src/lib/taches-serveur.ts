import "server-only";
import { and, asc, eq, lte } from "drizzle-orm";
import { db, pool, schema } from "@/db";
import { aujourdhui } from "@/lib/negoce-serveur";
import { genererEcheances } from "@/lib/abonnements-serveur";
import { joursRetard } from "@/lib/abonnements";
import { refDoc } from "@/lib/negoce";
import { socNum } from "@/lib/societe";
import { csvJeu, ecrireEchange, ecrituresNegoce } from "@/lib/echanges-serveur";
import { estTypeTache, maintenantParis, prochaineExecution } from "@/lib/taches";

type Tache = typeof schema.tachesPlanifiees.$inferSelect;
const SYSTEME = "Tâche planifiée";

/** Utilisateur au nom duquel les traitements automatiques écrivent (mouvements de stock, journal). */
async function acteur(tenantId: string) {
  const u = await db.query.users.findFirst({ where: and(eq(schema.users.tenantId, tenantId), eq(schema.users.active, true)), orderBy: asc(schema.users.createdAt), columns: { id: true } });
  return u ? { id: u.id, name: SYSTEME } : null;
}

async function relancesDuJour(tenantId: string, assigne: string) {
  const t = await db.query.tenants.findFirst({ where: eq(schema.tenants.id, tenantId), columns: { settings: true } });
  const delais = [1, 2, 3].map((n) => (t ? socNum(t.settings, "relances", `delai${n}`) : n * 15));
  const j = aujourdhui();
  const factures = await db.query.salesDocs.findMany({ where: and(eq(schema.salesDocs.tenantId, tenantId), eq(schema.salesDocs.type, "facture"), eq(schema.salesDocs.status, "a_regler")) });
  const faites = await db.query.relancesFactures.findMany({ where: eq(schema.relancesFactures.tenantId, tenantId) });
  let n = 0;
  for (const f of factures) {
    const ech = f.dueDate ?? f.date;
    if (ech >= j) continue;
    const retard = joursRetard(ech, j), du = delais.filter((x) => retard >= x).length;
    const fait = Math.max(0, ...faites.filter((r) => r.docId === f.id).map((r) => r.niveau));
    if (du <= fait) continue;
    const r = await pool.query(
      `insert into crm_taches (tenant_id, customer_id, title, due_date, assigned, auto_key, created_by) values ($1,$2,$3,$4,$5,$6,$7) on conflict do nothing`,
      [tenantId, f.customerId, `Relancer ${f.customerName} : facture ${refDoc("facture", f.number)} (${du}${du === 1 ? "re" : "e"} relance, ${retard} j de retard)`, j, assigne, `facture:${f.id}:${du}`, SYSTEME]);
    n += r.rowCount ?? 0;
  }
  return `${n} tâche(s) de relance créée(s)`;
}

async function executerType(t: Tache): Promise<string> {
  if (!estTypeTache(t.type)) throw new Error(`Type inconnu : ${t.type}`);
  if (t.type === "abonnements") {
    const u = await acteur(t.tenantId);
    if (!u) throw new Error("Aucun utilisateur actif");
    const n = (await genererEcheances(t.tenantId, u)).length;
    return `${n} facture(s) générée(s)`;
  }
  if (t.type === "relances") return relancesDuJour(t.tenantId, t.params.assigne ?? "");
  if (t.type === "export") {
    const r = await csvJeu(t.tenantId, t.params.jeu ?? "");
    const nom = await ecrireEchange(t.tenantId, t.params.jeu, r.csv);
    return `${r.lignes} ligne(s) dans ${nom}`;
  }
  if (t.type === "ecritures") {
    const te = await db.query.tenants.findFirst({ where: eq(schema.tenants.id, t.tenantId), columns: { settings: true } });
    if (!te) throw new Error("Entreprise introuvable");
    const [y, m] = aujourdhui().split("-").map(Number);
    const pm = m === 1 ? [y - 1, 12] : [y, m - 1];
    const du = `${pm[0]}-${String(pm[1]).padStart(2, "0")}-01`, au = `${pm[0]}-${String(pm[1]).padStart(2, "0")}-31`;
    const r = await ecrituresNegoce(t.tenantId, te.settings, du, au);
    const nom = await ecrireEchange(t.tenantId, `ecritures-${du.slice(0, 7)}`, r.csv);
    return `${r.rows.length} écriture(s) dans ${nom}`;
  }
  const j = aujourdhui();
  const titre = (t.params.titre || t.nom).slice(0, 160);
  const r = await pool.query(
    `insert into crm_taches (tenant_id, title, due_date, assigned, auto_key, created_by) values ($1,$2,$3,$4,$5,$6) on conflict do nothing`,
    [t.tenantId, titre, j, t.params.assigne ?? "", `rappel:${t.id}:${j}`, SYSTEME]);
  return r.rowCount ? `Tâche « ${titre} » créée` : "Déjà créée aujourd'hui";
}

/** Exécute une tâche et trace le résultat. `maintenant` = lancée à la main : l'échéance suivante ne change pas. */
export async function executerTache(t: Tache, declencheur: "auto" | "manuel") {
  const debut = maintenantParis();
  let statut = "ok", message = "";
  try { message = await executerType(t); } catch (e) { statut = "erreur"; message = (e as Error).message.slice(0, 300); }
  await db.insert(schema.tachesPlanifieesJournal).values({ tenantId: t.tenantId, tacheId: t.id, nom: t.nom, debut, statut, message, declencheur });
  await db.update(schema.tachesPlanifiees).set({ derniere: debut, dernierStatut: statut, dernierMessage: message }).where(eq(schema.tachesPlanifiees.id, t.id));
  return { statut, message };
}

let enCours = false;
/** Passage régulier : lance les tâches dont l'échéance est atteinte (toutes entreprises). */
export async function passageTaches() {
  if (enCours) return 0;
  enCours = true;
  let n = 0;
  try {
    const dues = await db.query.tachesPlanifiees.findMany({ where: and(eq(schema.tachesPlanifiees.actif, true), lte(schema.tachesPlanifiees.prochaine, maintenantParis())) });
    for (const t of dues) {
      // Échéance suivante prise avant l'exécution : pas de double lancement.
      const suivante = prochaineExecution(t);
      const pris = await pool.query(`update taches_planifiees set prochaine = $2 where id = $1 and prochaine = $3`, [t.id, suivante, t.prochaine]);
      if (!pris.rowCount) continue;
      await executerTache(t, "auto");
      n++;
    }
  } finally { enCours = false; }
  return n;
}
