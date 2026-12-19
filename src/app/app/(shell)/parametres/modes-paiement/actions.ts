"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { MODES_TYPES, ABREV_OP_RE, ABREV_RE, OPERATIONS_TYPES, codeDe, modesPaiement, proposerAbrev, operationsCaisse, TYPES_MODE, type ModePaiement, type OperationCaisse, type TypeMode } from "@/lib/modes-paiement";
import type { TenantSettings } from "@/lib/metiers";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const typeDe = (v: string): TypeMode => (v in TYPES_MODE ? (v as TypeMode) : "autre");

async function enregistrer(maj: (s: TenantSettings) => string | void, retour: string, message: string) {
  const { user, tenant } = await requireManager();
  const s = structuredClone(tenant.settings);
  s.company ??= {};
  const err = maj(s);
  if (err) redirect(`${retour}?err=${encodeURIComponent(err)}`);
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message });
  revalidatePath("/app", "layout");
  redirect(`${retour}?ok=1`);
}

/** Libellés, types et modes actifs (les actifs sont proposés en caisse). */
export async function enregistrerModes(f: FormData) {
  await enregistrer((s) => {
    const tous = modesPaiement(s);
    const libelles: Record<string, string> = {};
    const abrevs: Record<string, string> = {};
    const crees: ModePaiement[] = [];
    const vus = new Set<string>();
    for (const m of tous) {
      const label = str(f, `l_${m.code}`).slice(0, 40) || m.label;
      const abrev = str(f, `c_${m.code}`).toUpperCase();
      if (!ABREV_RE.test(abrev)) return `Code « ${abrev} » : exactement 3 lettres (A à Z), sans chiffre ni symbole.`;
      if (vus.has(abrev)) return `Le code ${abrev} est déjà pris par un autre mode.`;
      vus.add(abrev);
      if (m.fourni) { if (label !== m.label || s.company!.libellesPaiement?.[m.code]) libelles[m.code] = label; abrevs[m.code] = abrev; }
      else crees.push({ code: m.code, abrev, label, type: typeDe(str(f, `t_${m.code}`)) });
    }
    s.company!.abrevPaiement = abrevs;
    const opts: Record<string, { devise: string; coffre: boolean }> = {};
    for (const m of tous) opts[m.code] = { devise: str(f, `d_${m.code}`) || m.devise || "EUR", coffre: f.get(`k_${m.code}`) === "on" };
    s.company!.optsPaiement = opts;
    const actifs = tous.map((m) => m.code).filter((c) => f.get(`a_${c}`) === "on");
    if (!actifs.length) return "Au moins un mode de paiement doit rester actif.";
    s.company!.libellesPaiement = libelles;
    s.company!.modesPaiement = crees;
    s.paymentMethods = actifs;
  }, "/app/parametres/modes-paiement", "Modes de paiement modifiés");
}

export async function ajouterMode(f: FormData) {
  const label = str(f, "label").slice(0, 40);
  const saisi = str(f, "abrev").toUpperCase();
  await enregistrer((s) => {
    if (!label) return "Libellé obligatoire.";
    const tous = modesPaiement(s);
    if (saisi && !ABREV_RE.test(saisi)) return "Code : exactement 3 lettres (A à Z), sans chiffre ni symbole.";
    if (saisi && tous.some((m) => m.abrev === saisi)) return `Le code ${saisi} est déjà pris par un autre mode.`;
    if (tous.some((m) => m.label.toLowerCase() === label.toLowerCase())) return "Ce mode de paiement existe déjà.";
    const m: ModePaiement = { code: codeDe(label, tous.map((x) => x.code)), abrev: saisi || proposerAbrev(label, tous.map((x) => x.abrev)), label, type: typeDe(str(f, "type")) };
    s.company!.modesPaiement = [...(s.company!.modesPaiement ?? []), m];
    s.paymentMethods = [...s.paymentMethods, m.code];
  }, "/app/parametres/modes-paiement", `Mode de paiement créé : ${label}`);
}

/** Ajoute les modes de la liste type qui n'existent pas encore (même code ou même libellé = ignoré). */
export async function chargerListeType() {
  await enregistrer((s) => {
    const tous = modesPaiement(s);
    const codes = tous.map((m) => m.code);
    const abrevs = new Set(tous.map((m) => m.abrev));
    const libs = new Set(tous.map((m) => m.label.toLowerCase()));
    for (const [abrev, label, devise, type, caisse] of MODES_TYPES) {
      if (abrevs.has(abrev) || libs.has(label.toLowerCase())) continue;
      const code = codeDe(label, codes); codes.push(code); abrevs.add(abrev);
      s.company!.modesPaiement = [...(s.company!.modesPaiement ?? []), { code, abrev, label, type }];
      s.company!.optsPaiement = { ...(s.company!.optsPaiement ?? {}), [code]: { devise, coffre: false } };
      if (caisse) s.paymentMethods = [...s.paymentMethods, code];
    }
  }, "/app/parametres/modes-paiement", "Liste type de modes de paiement chargée");
}

/** Un mode déjà utilisé (ticket ou opération) ne se supprime pas : il se désactive. */
export async function supprimerMode(f: FormData) {
  const { tenant } = await requireManager();
  const code = str(f, "code");
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.payments)
    .innerJoin(schema.sales, eq(schema.sales.id, schema.payments.saleId))
    .where(and(eq(schema.sales.tenantId, tenant.id), eq(schema.payments.method, code)));
  const [{ o }] = await db.select({ o: sql<number>`count(*)::int` }).from(schema.operationsCaisse).where(and(eq(schema.operationsCaisse.tenantId, tenant.id), sql`(${schema.operationsCaisse.mode} = ${code} or ${schema.operationsCaisse.reglement} = ${code})`));
  await enregistrer((s) => {
    const m = modesPaiement(s).find((x) => x.code === code);
    if (!m || m.fourni) return "Ce mode ne peut pas être supprimé.";
    if (n || o) return "Mode déjà utilisé : décoche « Actif » pour ne plus le proposer.";
    if (operationsCaisse(s).some((x) => x.mode === code || x.modes?.includes(code))) return "Mode lié à une opération de caisse.";
    s.company!.modesPaiement = (s.company!.modesPaiement ?? []).filter((x: ModePaiement) => x.code !== code);
    s.paymentMethods = s.paymentMethods.filter((x) => x !== code);
    if (!s.paymentMethods.length) s.paymentMethods = ["especes"];
  }, "/app/parametres/modes-paiement", `Mode de paiement supprimé : ${code}`);
}

const lireOp = (f: FormData, p: string, s: TenantSettings, code: string, pris: Set<string>): OperationCaisse | string => {
  const label = str(f, `${p}label`).slice(0, 40);
  const connus = modesPaiement(s).map((m) => m.code);
  const modes = [...new Set(f.getAll(`${p}modes`).map(String))].filter((m) => connus.includes(m));
  if (!label) return "Libellé obligatoire.";
  if (!modes.length) return "Coche au moins un mode de paiement.";
  const mode = modes[0];
  let abrev = str(f, `${p}abrev`).toUpperCase();
  if (!abrev) abrev = proposerAbrev(label, pris);
  if (!ABREV_OP_RE.test(abrev)) return `Code « ${abrev} » : 2 à 5 lettres (A à Z), sans chiffre ni symbole.`;
  if (pris.has(abrev)) return `Le code ${abrev} est déjà pris par une autre opération.`;
  pris.add(abrev);
  return { code, abrev, label, sens: str(f, `${p}sens`) === "sortie" ? "sortie" : "entree", mode, modes, reglementLibre: false, commentaire: f.get(`${p}comm`) === "on", actif: f.get(`${p}actif`) === "on" };
};

export async function enregistrerOperations(f: FormData) {
  await enregistrer((s) => {
    const ops: OperationCaisse[] = [];
    const pris = new Set<string>();
    for (const o of operationsCaisse(s)) {
      const r = lireOp(f, `${o.code}_`, s, o.code, pris);
      if (typeof r === "string") return r;
      ops.push(r);
    }
    s.company!.operationsCaisse = ops;
  }, "/app/parametres/operations-caisse", "Opérations de caisse modifiées");
}

export async function ajouterOperation(f: FormData) {
  await enregistrer((s) => {
    const ops = operationsCaisse(s);
    const r = lireOp(f, "n_", s, codeDe(str(f, "n_label"), ops.map((o) => o.code)), new Set(ops.map((o) => o.abrev).filter((x): x is string => !!x)));
    if (typeof r === "string") return r;
    s.company!.operationsCaisse = [...ops, { ...r, actif: true }];
  }, "/app/parametres/operations-caisse", `Opération de caisse créée : ${str(f, "n_label")}`);
}

export async function supprimerOperation(f: FormData) {
  const { tenant } = await requireManager();
  const code = str(f, "code");
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.operationsCaisse).where(and(eq(schema.operationsCaisse.tenantId, tenant.id), eq(schema.operationsCaisse.operation, code)));
  await enregistrer((s) => {
    if (n) return "Opération déjà utilisée : décoche « Active » pour ne plus la proposer.";
    s.company!.operationsCaisse = operationsCaisse(s).filter((o) => o.code !== code);
  }, "/app/parametres/operations-caisse", `Opération de caisse supprimée : ${code}`);
}

/** Ajoute la liste type d'opérations de caisse (celles dont le code existe déjà ne sont pas touchées). */
export async function ajouterOperationsTypes() {
  await enregistrer((s) => {
    const ops = [...operationsCaisse(s)];
    const abrevs = new Set(ops.map((o) => o.abrev).filter(Boolean));
    const codes = new Set(ops.map((o) => o.code));
    for (const t of OPERATIONS_TYPES) {
      if (abrevs.has(t.abrev)) continue;
      const mode = modesPaiement(s).some((m) => m.code === t.mode) ? t.mode : "especes";
      let code = t.abrev.toLowerCase();
      while (codes.has(code)) code += "_";
      codes.add(code);
      ops.push({ code, abrev: t.abrev, label: t.label, sens: t.sens, mode, reglementLibre: t.libre, commentaire: t.comm, actif: t.actif });
    }
    s.company!.operationsCaisse = ops;
  }, "/app/parametres/operations-caisse", "Opérations de caisse types ajoutées");
}

/** Import d'un fichier CSV (séparateur « ; » ou « , ») : colonnes Code, Libellé, puis Sens (entrée/sortie) et Mode facultatifs (plusieurs modes séparés par « | », ex. especes|cb). */
export async function importerOperations(f: FormData) {
  const fichier = f.get("fichier");
  const texte = fichier instanceof File ? await fichier.text() : "";
  await enregistrer((s) => {
    if (!texte.trim()) return "Fichier vide ou illisible : enregistre-le au format CSV.";
    const ops = [...operationsCaisse(s)];
    const abrevs = new Set(ops.map((o) => o.abrev).filter(Boolean));
    const codes = new Set(ops.map((o) => o.code));
    const lignes = texte.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
    const sep = (lignes[0].match(/;/g) ?? []).length >= (lignes[0].match(/,/g) ?? []).length ? ";" : ",";
    let ajoutees = 0;
    for (const l of lignes) {
      const [c, lib, sens, mode] = l.split(sep).map((x) => x.trim().replace(/^"|"$/g, ""));
      const abrev = (c ?? "").toUpperCase();
      if (!ABREV_OP_RE.test(abrev) || !lib || abrevs.has(abrev)) continue; // en-tête, doublon ou ligne invalide : ignorée
      const connus = modesPaiement(s).map((x) => x.code);
      const liste = [...new Set((mode ?? "").split(/[|+/]/).map((x) => x.trim()).filter((x) => connus.includes(x)))];
      const m = liste[0] ?? "especes";
      let code = abrev.toLowerCase();
      while (codes.has(code)) code += "_";
      abrevs.add(abrev); codes.add(code);
      ops.push({ code, abrev, label: lib.slice(0, 40), sens: /^sortie/i.test(sens ?? "") ? "sortie" : "entree", mode: m, modes: liste.length > 1 ? liste : undefined, reglementLibre: false, commentaire: false, actif: true });
      ajoutees++;
    }
    if (!ajoutees) return "Aucune opération à ajouter : colonnes attendues Code (2 à 5 lettres), Libellé, puis Sens et Mode facultatifs.";
    s.company!.operationsCaisse = ops;
  }, "/app/parametres/operations-caisse", "Opérations de caisse importées");
}
