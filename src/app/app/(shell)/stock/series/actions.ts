"use server";

import { enregistrerRapport, lienRapport } from "@/lib/rapports";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { lireTableur } from "@/lib/tableur";
import { principalDe } from "@/lib/transferts";
import { articlesSuivis, entrerNumeros, evt, lireNumeros } from "@/lib/series";

/** Numéros de série d'une réception (scan ou saisie, un par ligne). */
export async function saisirSeriesReception(f: FormData) {
  const { user, tenant } = await requireManager();
  const r = await db.query.receptions.findFirst({ where: and(eq(schema.receptions.id, String(f.get("reception"))), eq(schema.receptions.tenantId, tenant.id)) });
  if (!r) redirect("/app/stock/receptions");
  const ref = "R" + String(r.number).padStart(5, "0");
  const depot = principalDe(tenant.settings);
  const suivis = await articlesSuivis(db, tenant.id, r.lines.map((l) => l.productId));
  const refuses: string[] = [];
  let n = 0;
  for (const l of r.lines) {
    if (!suivis.has(l.productId)) continue;
    const nums = lireNumeros(String(f.get(`s_${l.productId}`) ?? ""));
    if (!nums.length) continue;
    refuses.push(...(await entrerNumeros(db, tenant.id, l.productId, nums, depot, evt("reception", ref, user.name, `Réception ${ref} — ${r.supplier}`))));
    n += nums.length;
  }
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "stock", message: `Numéros de série de la réception ${ref} : ${n - refuses.length} enregistré(s)` });
  revalidatePath("/app/stock", "layout");
  const msg = refuses.length ? `err=${encodeURIComponent(`Déjà en stock, non repris : ${refuses.join(", ")}`)}` : `ok=${encodeURIComponent(`${n} numéro(s) de série enregistré(s).`)}`;
  redirect(`/app/stock/series/saisie?reception=${r.id}&${msg}`);
}

/** Import de numéros de série (CSV ou Excel) : colonnes numéro et code article (ou code-barres), dimension facultative. */
export async function importerSeries(f: FormData) {
  const { user, tenant } = await requireManager();
  const fichier = f.get("fichier");
  const back = "/app/stock/series";
  if (!(fichier instanceof File) || !fichier.size) redirect(`${back}?err=${encodeURIComponent("Choisis un fichier.")}`);
  let t: string[][];
  try { t = await lireTableur(fichier); } catch (e) { redirect(`${back}?err=${encodeURIComponent(e instanceof Error ? e.message : "Fichier illisible")}`); }
  const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  const h = (t[0] ?? []).map(norm);
  const col = (...m: string[]) => h.findIndex((x) => m.some((k) => x.includes(k)));
  const cNum = col("serie", "numero", "serial", "imei"), cCode = col("code barre", "ean", "code", "reference", "ref"), cDim = col("dimension", "taille");
  if (cNum < 0 || cCode < 0 || cNum === cCode) redirect(`${back}?err=${encodeURIComponent("Colonnes attendues : numero_serie et code (code article ou code-barres).")}`);
  const prods = await db.query.products.findMany({ where: eq(schema.products.tenantId, tenant.id), columns: { id: true, sku: true, variant: true, profile: true, parentId: true } });
  const parents = new Set(prods.map((p) => p.parentId).filter(Boolean));
  const suivis = await articlesSuivis(db, tenant.id, prods.map((p) => p.id));
  const depot = principalDe(tenant.settings);
  const parArticle = new Map<string, string[]>();
  const erreurs: string[] = [];
  t.slice(1).forEach((l, i) => {
    const code = (l[cCode] ?? "").trim(), num = (l[cNum] ?? "").trim().toUpperCase(), dim = cDim >= 0 ? norm(l[cDim] ?? "") : "";
    if (!code || !num) return;
    const p = prods.find((x) => x.profile.codeBarre === code) ?? prods.filter((x) => !parents.has(x.id) && x.sku?.toLowerCase() === code.toLowerCase()).find((x, _, a) => (dim ? norm((x.variant?.values ?? []).join(" ")) === dim : a.length === 1));
    if (!p) { erreurs.push(`ligne ${i + 2} : article ${code} inconnu`); return; }
    if (!suivis.has(p.id)) { erreurs.push(`ligne ${i + 2} : ${code} n'est pas suivi par numéro de série`); return; }
    parArticle.set(p.id, [...(parArticle.get(p.id) ?? []), num.slice(0, 60)]);
  });
  let n = 0;
  const refuses: string[] = [];
  for (const [pid, nums] of parArticle) { refuses.push(...(await entrerNumeros(db, tenant.id, pid, [...new Set(nums)], depot, evt("import", fichier.name.slice(0, 60), user.name)))); n += new Set(nums).size; }
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "import", message: `Import de numéros de série « ${fichier.name.slice(0, 60)} » : ${n - refuses.length} enregistré(s), ${erreurs.length + refuses.length} refusé(s)` });
  revalidatePath("/app/stock", "layout");
  const rapport = await enregistrerRapport(tenant.id, {
    titre: "Rapport d'import : numéros de série", par: user.name,
    infos: [["Fichier", fichier.name.slice(0, 120)], ["Type d'import", "Numéros de série"]],
    compteurs: [["Lignes lues", t.length - 1], ["Enregistrés", n - refuses.length], ["Refusés", erreurs.length + refuses.length]],
    sections: [{ titre: "Lignes rejetées", colonnes: ["Motif"], lignes: [...erreurs, ...refuses.map((x) => `${x} : déjà en stock`)].map((x) => [x]) }],
  });
  const det = [...erreurs.slice(0, 8), ...(refuses.length ? [`déjà en stock : ${refuses.slice(0, 8).join(", ")}`] : [])].join(" ; ");
  redirect(lienRapport(rapport, `${back}?ok=${encodeURIComponent(`${n - refuses.length} numéro(s) importé(s).`)}${det ? `&err=${encodeURIComponent(det)}` : ""}`));
}
