"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { reglePropre, CIBLES_PROMO, CLIENTS_PROMO, TYPES_PROMO, type RegleP } from "@/lib/promotions";

const LISTE = "/app/ventes/promotions";
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const num = (f: FormData, k: string) => { const v = Number(str(f, k).replace(",", ".").replace(/\s/g, "")); return Number.isFinite(v) ? v : 0; };
const cents = (f: FormData, k: string) => Math.max(0, Math.round(num(f, k) * 100));
const date = (f: FormData, k: string) => (/^\d{4}-\d{2}-\d{2}$/.test(str(f, k)) ? str(f, k) : null);

/** Règle à partir du formulaire de la fiche. */
function regleDuFormulaire(f: FormData): RegleP {
  const type = (str(f, "type") in TYPES_PROMO ? str(f, "type") : "pct") as RegleP["type"];
  const cible = (str(f, "cible") in CIBLES_PROMO ? str(f, "cible") : "tous") as RegleP["cible"];
  const totalMode = str(f, "totalMode") === "montant" ? "montant" : "pct";
  // Prix promotionnel par article : un prix TTC par article choisi (champs prix_<id>).
  const prixArticles = type === "prixArticle"
    ? Object.fromEntries(f.getAll("valeurs").map(String).filter(Boolean).map((id) => [id, cents(f, `prix_${id}`)]).filter(([, c]) => (c as number) > 0))
    : undefined;
  const valeur = type === "pct" || (type === "total" && totalMode === "pct") ? Math.min(100, Math.max(0, num(f, "valeur"))) : type === "xpoury" || type === "lot" ? 0 : cents(f, "valeur");
  return reglePropre({
    type, valeur, totalMode, seuilCents: cents(f, "seuil"),
    acheter: num(f, "acheter"), payer: num(f, "payer"), lotQte: num(f, "lotQte"), lotPrixCents: cents(f, "lotPrix"),
    cible, valeurs: cible === "tous" ? [] : f.getAll("valeurs").map(String).filter(Boolean),
    jours: f.getAll("jours").map(Number),
    heureDebut: str(f, "heureDebut") || undefined, heureFin: str(f, "heureFin") || undefined,
    etablissements: f.getAll("etablissements").map(String).filter(Boolean),
    depots: f.getAll("depots").map(String).filter(Boolean),
    prixArticles,
    clients: (str(f, "clients") in CLIENTS_PROMO ? str(f, "clients") : "tous") as RegleP["clients"],
    cumulable: f.get("cumulable") === "on", priorite: Math.round(num(f, "priorite")),
    plafondCents: cents(f, "plafond") || undefined, quantiteMax: Math.round(num(f, "quantiteMax")) || undefined,
  });
}

function controle(nom: string, r: RegleP, debut: string | null, fin: string | null): string | null {
  if (!nom) return "Donne un nom à la promotion.";
  if (debut && fin && fin < debut) return "La date de fin est avant la date de début.";
  if (r.type === "prixArticle" && !r.valeurs.length) return "Choisis au moins un article et indique son prix promotionnel.";
  if (r.cible !== "tous" && !r.valeurs.length) return "Choisis au moins un élément pour la cible.";
  if (r.type === "pct" && !(r.valeur > 0)) return "Indique le pourcentage de remise.";
  if ((r.type === "montant" || r.type === "prix") && !(r.valeur > 0)) return r.type === "prix" ? "Indique le prix promotionnel." : "Indique le montant de la remise.";
  if (r.type === "xpoury" && !((r.acheter ?? 0) > (r.payer ?? 0))) return "Le nombre d'articles achetés doit dépasser le nombre payé.";
  if (r.type === "lot" && !((r.lotQte ?? 0) >= 2 && (r.lotPrixCents ?? 0) > 0)) return "Indique la quantité du lot (2 ou plus) et son prix.";
  if (r.type === "total" && !(r.valeur > 0)) return "Indique la remise sur le total.";
  if ((r.heureDebut && !r.heureFin) || (!r.heureDebut && r.heureFin)) return "Indique l'heure de début et l'heure de fin.";
  return null;
}

export async function enregistrerPromo(f: FormData) {
  const { user, tenant, ecrire } = await requireManager();
  const id = str(f, "id");
  const retour = id ? `${LISTE}/fiche?id=${id}` : `${LISTE}/fiche`;
  if (!ecrire) redirect(`${retour}${id ? "&" : "?"}lecture=1`);
  const nom = str(f, "nom").slice(0, 80);
  const debut = date(f, "debut"), fin = date(f, "fin");
  const regle = regleDuFormulaire(f);
  const err = controle(nom, regle, debut, fin);
  if (err) redirect(`${retour}${id ? "&" : "?"}err=${encodeURIComponent(err)}`);
  const actif = f.get("actif") === "on";
  let n: number;
  if (id) {
    const [r] = await db.update(schema.promotions).set({ nom, actif, debut, fin, regle, updatedAt: new Date(), updatedBy: user.name })
      .where(and(eq(schema.promotions.id, id), eq(schema.promotions.tenantId, tenant.id))).returning({ number: schema.promotions.number });
    if (!r) redirect(`${LISTE}?err=${encodeURIComponent("Promotion introuvable")}`);
    n = r.number;
  } else {
    n = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"promo:" + tenant.id}))`);
      const [{ max }] = await tx.select({ max: sql<number>`coalesce(max(${schema.promotions.number}), 0)` }).from(schema.promotions).where(eq(schema.promotions.tenantId, tenant.id));
      const number = Number(max) + 1;
      await tx.insert(schema.promotions).values({ tenantId: tenant.id, number, nom, actif, debut, fin, regle, createdBy: user.name });
      return number;
    });
  }
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Promotion ${id ? "modifiée" : "créée"} : N° ${n} ${nom}` });
  revalidatePath("/app", "layout");
  redirect(`${LISTE}?ok=${encodeURIComponent(`Promotion N° ${n} enregistrée`)}`);
}

export async function dupliquerPromo(f: FormData) {
  const { user, tenant, ecrire } = await requireManager();
  if (!ecrire) redirect(`${LISTE}?lecture=1`);
  const src = await db.query.promotions.findFirst({ where: and(eq(schema.promotions.id, str(f, "id")), eq(schema.promotions.tenantId, tenant.id)) });
  if (!src) redirect(LISTE);
  const id = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"promo:" + tenant.id}))`);
    const [{ max }] = await tx.select({ max: sql<number>`coalesce(max(${schema.promotions.number}), 0)` }).from(schema.promotions).where(eq(schema.promotions.tenantId, tenant.id));
    const [r] = await tx.insert(schema.promotions).values({ tenantId: tenant.id, number: Number(max) + 1, nom: `${src.nom} (copie)`.slice(0, 80), actif: false, debut: src.debut, fin: src.fin, regle: src.regle, createdBy: user.name }).returning({ id: schema.promotions.id });
    return r.id;
  });
  revalidatePath(LISTE);
  // La copie est inactive : on l'ouvre pour l'ajuster avant de l'activer.
  redirect(`${LISTE}/fiche?id=${id}&ok=1`);
}

export async function basculerPromo(f: FormData) {
  const { user, tenant, ecrire } = await requireManager();
  if (!ecrire) redirect(`${LISTE}?lecture=1`);
  const [r] = await db.update(schema.promotions).set({ actif: sql`not ${schema.promotions.actif}`, updatedAt: new Date(), updatedBy: user.name })
    .where(and(eq(schema.promotions.id, str(f, "id")), eq(schema.promotions.tenantId, tenant.id))).returning({ number: schema.promotions.number, actif: schema.promotions.actif, nom: schema.promotions.nom });
  if (r) await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Promotion ${r.actif ? "activée" : "désactivée"} : N° ${r.number} ${r.nom}` });
  revalidatePath("/app", "layout");
  redirect(`${LISTE}${str(f, "qs") ? `?${str(f, "qs")}` : ""}`);
}

export async function supprimerPromo(f: FormData) {
  const { user, tenant, supprimer } = await requireManager();
  if (!supprimer) redirect(`${LISTE}?refus=suppression`);
  const [r] = await db.delete(schema.promotions).where(and(eq(schema.promotions.id, str(f, "id")), eq(schema.promotions.tenantId, tenant.id))).returning({ number: schema.promotions.number, nom: schema.promotions.nom });
  // Les tickets gardent le nom et le montant de la promotion (sale_lines.promos) : la suppression n'efface rien de l'historique.
  if (r) await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Promotion supprimée : N° ${r.number} ${r.nom}` });
  revalidatePath("/app", "layout");
  redirect(`${LISTE}?ok=${encodeURIComponent("Promotion supprimée")}`);
}
