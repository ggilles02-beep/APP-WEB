import { FUSEAU } from "@/lib/fuseau";
import "server-only";
// Rubrique Administration › Tables : lecture des tables de la base, limitée aux données de l'entreprise connectée.
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";

type Filtre = "tenant" | "vente" | "soi";
export type TableDef = { nom: string; label: string; description: string; filtre: Filtre; masque?: string[] };

/** Tables consultables. Les noms viennent de cette liste, jamais de l'adresse : aucune requête libre. */
export const TABLES: TableDef[] = [
  { nom: "tenants", label: "Entreprise", description: "Fiche de l'entreprise et ses réglages", filtre: "soi" },
  { nom: "users", label: "Utilisateurs", description: "Comptes et rôles", filtre: "tenant", masque: ["password_hash"] },
  { nom: "categories", label: "Catégories", description: "Catégories d'articles", filtre: "tenant" },
  { nom: "products", label: "Articles", description: "Articles génériques et dimensionnés, prix, stock", filtre: "tenant" },
  { nom: "tiers", label: "Tiers", description: "Clients, prospects et fournisseurs (colonne type)", filtre: "tenant" },
  { nom: "sales", label: "Ventes (tickets)", description: "Tickets de caisse", filtre: "tenant" },
  { nom: "sale_lines", label: "Lignes de tickets", description: "Articles vendus sur chaque ticket", filtre: "vente" },
  { nom: "payments", label: "Règlements", description: "Paiements des tickets", filtre: "vente" },
  { nom: "days", label: "Journées de caisse", description: "Ouvertures, fermetures, comptages", filtre: "tenant" },
  { nom: "closures", label: "Clôtures Z", description: "Clôtures de caisse", filtre: "tenant" },
  { nom: "stock_movements", label: "Mouvements de stock", description: "Entrées, sorties, inventaires", filtre: "tenant" },
  { nom: "pieces_achat", label: "Pièces d'achat", description: "Commandes, annonces, réceptions, factures et avoirs fournisseurs (colonne nature)", filtre: "tenant" },
  { nom: "inventories", label: "Inventaires", description: "Comptages d'inventaire", filtre: "tenant" },
  { nom: "pieces_vente", label: "Pièces de vente", description: "Devis, commandes, livraisons, factures, avoirs… (colonne nature)", filtre: "tenant" },
  { nom: "table_tickets", label: "Tables (restaurant)", description: "Additions en cours par table", filtre: "tenant" },
  { nom: "appointments", label: "Rendez-vous", description: "Planning", filtre: "tenant" },
  { nom: "events", label: "Journal des évènements", description: "Traçabilité des actions", filtre: "tenant" },
  { nom: "preferences", label: "Préférences", description: "Tickets en attente, recherches enregistrées, modèles", filtre: "tenant" },
  { nom: "assets", label: "Fichiers", description: "Logo et images", filtre: "tenant", masque: ["data"] },
];

const ident = (s: string) => sql.raw(`"${s.replace(/"/g, "")}"`);

function where(t: TableDef, tenantId: string): SQL {
  if (t.filtre === "soi") return sql`${ident(t.nom)}."id" = ${tenantId}`;
  if (t.filtre === "vente") return sql`${ident(t.nom)}."sale_id" in (select "id" from "sales" where "tenant_id" = ${tenantId})`;
  return sql`${ident(t.nom)}."tenant_id" = ${tenantId}`;
}

export type Colonne = { nom: string; type: string };
export async function colonnes(t: TableDef): Promise<Colonne[]> {
  const r = await db.execute(sql`select column_name, data_type from information_schema.columns where table_schema = 'public' and table_name = ${t.nom} order by ordinal_position`);
  return (r.rows as { column_name: string; data_type: string }[]).filter((c) => c.column_name !== "tenant_id" && !(t.masque ?? []).includes(c.column_name)).map((c) => ({ nom: c.column_name, type: c.data_type }));
}

export async function compter(tenantId: string) {
  const out = new Map<string, number>();
  for (const t of TABLES) {
    const r = await db.execute(sql`select count(*)::int as n from ${ident(t.nom)} where ${where(t, tenantId)}`);
    out.set(t.nom, Number((r.rows[0] as { n: number }).n));
  }
  return out;
}

/** Lignes d'une table : recherche dans toutes les colonnes visibles, tri sur une colonne, pagination. */
export async function lignes(t: TableDef, tenantId: string, o: { q?: string; tri?: string; sens?: string; page?: number; taille?: number }) {
  const cols = await colonnes(t);
  const noms = cols.map((c) => c.nom);
  const select = sql.join(cols.map((c) => sql`${ident(t.nom)}.${ident(c.nom)}`), sql`, `);
  const texte = sql`concat_ws(' ', ${sql.join(cols.map((c) => sql`${ident(t.nom)}.${ident(c.nom)}::text`), sql`, `)})`;
  const filtre = o.q ? sql`${where(t, tenantId)} and ${texte} ilike ${"%" + o.q + "%"}` : where(t, tenantId);
  const tri = o.tri && noms.includes(o.tri) ? o.tri : noms.includes("created_at") ? "created_at" : noms[0];
  const sens = sql.raw(o.sens === "asc" ? "asc" : o.sens === "desc" ? "desc" : tri === "created_at" ? "desc" : "asc");
  const taille = Math.min(5000, Math.max(1, o.taille ?? 100));
  const page = Math.max(1, o.page ?? 1);
  const [r, n] = await Promise.all([
    db.execute(sql`select ${select} from ${ident(t.nom)} where ${filtre} order by ${ident(t.nom)}.${ident(tri)} ${sens} nulls last limit ${taille} offset ${(page - 1) * taille}`),
    db.execute(sql`select count(*)::int as n from ${ident(t.nom)} where ${filtre}`),
  ]);
  return { cols, rows: r.rows as Record<string, unknown>[], total: Number((n.rows[0] as { n: number }).n), tri, page, taille };
}

/** Valeur lisible d'une cellule. */
export function texteCellule(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toLocaleString("fr-FR", { timeZone: FUSEAU });
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}
