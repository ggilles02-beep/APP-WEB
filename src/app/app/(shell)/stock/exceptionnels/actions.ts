"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray, like, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { addMovement } from "@/lib/stock";
import { logEvent } from "@/lib/events";
import { DEFAULT_ENTREES, DEFAULT_MARKDOWN } from "@/lib/metiers";
import { etablissementsFor } from "@/lib/societe";

const num = (v: unknown) => {
  const n = Number(String(v ?? "").replace(",", ".").replace(/\s/g, ""));
  return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : 0;
};

/** Prochain n° de pièce de mouvement exceptionnel : ME00001, ME00002… */
async function prochainePiece(tenantId: string) {
  const m = schema.stockMovements;
  const [r] = await db
    .select({ n: sql<number>`coalesce(max(substring(${m.piece} from 3)::int), 0)::int` })
    .from(m)
    .where(and(eq(m.tenantId, tenantId), like(m.piece, "ME%")));
  return "ME" + String((r?.n ?? 0) + 1).padStart(5, "0");
}

/** Saisie d'une pièce de mouvement exceptionnel : un sens (sortie ou entrée), un motif, un établissement, plusieurs lignes. */
export async function saisirPieceExceptionnelle(f: FormData) {
  const { user, tenant } = await requireManager();
  const back = "/app/stock/exceptionnels";
  const err = (m: string) => redirect(`${back}?err=${encodeURIComponent(m)}`);
  const sens = String(f.get("sens")) === "entree" ? "entree" : "sortie";
  const motifs = sens === "sortie" ? tenant.settings.markdownReasons ?? DEFAULT_MARKDOWN : tenant.settings.entryReasons ?? DEFAULT_ENTREES;
  const motif = String(f.get("motif") ?? "").trim();
  if (!motif || !motifs.includes(motif)) err("Choisis un motif.");
  const { etablissements } = etablissementsFor(tenant.settings);
  const etab = String(f.get("etablissement") ?? "") || etablissements[0]?.code || "";
  const commentaire = String(f.get("commentaire") ?? "").trim();
  const ids = f.getAll("line_product").map(String);
  const qtys = f.getAll("line_qty");
  const lignes = ids.map((id, i) => ({ id, qty: num(qtys[i]) })).filter((l) => l.id && l.qty > 0);
  if (!lignes.length) err("Indique au moins un article et une quantité.");
  const prods = await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenant.id), inArray(schema.products.id, lignes.map((l) => l.id))) });
  const connus = new Set(prods.map((p) => p.id));
  const piece = await prochainePiece(tenant.id);
  const note = [motif, commentaire].filter(Boolean).join(" — ");
  let n = 0;
  await db.transaction(async (tx) => {
    for (const l of lignes) {
      if (!connus.has(l.id)) continue;
      await addMovement({ tenantId: tenant.id, userId: user.id, productId: l.id, type: sens, quantity: l.qty, note, piece, motif, etablissement: etab }, tx);
      n++;
    }
  });
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "stock", message: `Mouvement exceptionnel ${piece} : ${sens === "sortie" ? "sortie" : "entrée"} « ${motif} », ${n} ligne(s)` });
  revalidatePath("/app/stock", "layout");
  redirect(`${back}?ok=${encodeURIComponent(`Pièce ${piece} enregistrée : ${sens === "sortie" ? "sortie" : "entrée"} de ${n} article(s), stock mis à jour.`)}&piece=${piece}`);
}
