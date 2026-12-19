"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import {
  CATEGORIES_CHARGES, CHARGES_TYPES, INDIC_AXE, PERIODICITES, baseHistorique, configPrev, estNiveau, estScenario, etabsDe, realise, scenariosPerso, serieReel, sousReel, zero, type Scenario, type ScenarioPerso,
} from "@/lib/previsionnel";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const num = (v: unknown) => { const n = Number(String(v ?? "").replace(/\s/g, "").replace(/ /g, "").replace(",", ".").replace("€", "")); return Number.isFinite(n) ? n : 0; };
const annee = (f: FormData) => { const a = Number(str(f, "annee")); return a >= 2000 && a <= 2100 ? a : new Date().getFullYear(); };
const journal = (tenantId: string, user: { id: string; name: string }, message: string) => logEvent({ tenantId, userId: user.id, userName: user.name, type: "parametres", message });
const fini = (to: string) => { revalidatePath("/app/parametres/previsionnel", "layout"); revalidatePath("/app/statistiques/previsionnel", "layout"); redirect(to); };

async function ecrire(tenantId: string, a: number, scenario: string, etab: string, axe: string, cle: string, indicateur: string, mois: number[]) {
  const vals = { tenantId, annee: a, scenario, etablissement: etab, axe, cle, indicateur, mois, updatedAt: new Date() };
  await db.insert(schema.budgets).values(vals).onConflictDoUpdate({
    target: [schema.budgets.tenantId, schema.budgets.annee, schema.budgets.scenario, schema.budgets.etablissement, schema.budgets.axe, schema.budgets.cle, schema.budgets.indicateur],
    set: { mois, updatedAt: new Date() },
  });
}

/** Enregistre la grille d'objectifs (clé de ligne « indicateur » ou « cle::indicateur » pour famille/vendeur). */
export async function enregistrerObjectifs(f: FormData) {
  const { user, tenant } = await requireManager();
  const a = annee(f), sc = str(f, "scenario"), etab = str(f, "etab"), axe = str(f, "axe") || "global";
  const back = `/app/parametres/previsionnel?annee=${a}&scenario=${sc}&etab=${etab}&axe=${axe}`;
  if (!estScenario(sc, tenant.settings) || !etab) redirect(back);
  for (const k of f.getAll("cles").map(String)) {
    const [cle, indic] = k.includes("::") ? k.split("::") : ["", k];
    const unite = indic === "tickets" ? 1 : 100;
    const mois = Array.from({ length: 12 }, (_, m) => Math.round(num(f.get(`${k}__${m}`)) * unite));
    await ecrire(tenant.id, a, sc, etab, axe, cle, indic, mois);
  }
  await journal(tenant.id, user, `Prévisionnel ${a} (${sc}, ${etab}, ${axe}) : objectifs enregistrés`);
  fini(`${back}&ok=1`);
}

/** Génère les objectifs depuis l'historique (N-1 complété), avec une évolution en %, pour un ou tous les établissements. */
export async function genererObjectifs(f: FormData) {
  const { user, tenant } = await requireManager();
  const a = annee(f), sc = (estScenario(str(f, "scenario"), tenant.settings) ? str(f, "scenario") : "realiste") as Scenario, axe = str(f, "axe") || "global";
  const cible = str(f, "etab");
  const pct = num(f.get("pct"));
  const [n1, n] = await Promise.all([realise(tenant, a - 1), realise(tenant, a)]);
  const { list } = etabsDe(tenant.settings);
  const etabs = cible === "*" || !cible ? list.map((e) => e.code) : [cible];
  const c = 1 + pct / 100;
  for (const e of etabs) {
    if (axe === "global") {
      for (const i of INDIC_AXE.global) {
        const b = baseHistorique(serieReel(n1, i, e), serieReel(n, i, e), i, a);
        await ecrire(tenant.id, a, sc, e, "global", "", i, b.map((x) => Math.round(x * (estNiveau(i) ? 1 : c))));
      }
    } else {
      const ax = axe === "vendeur" ? "vendeur" : "famille";
      const h1 = sousReel(n1, ax, e), h = sousReel(n, ax, e);
      for (const k of new Set([...h1.keys(), ...h.keys()])) {
        for (const i of INDIC_AXE[ax]) {
          const b = baseHistorique(h1.get(k)?.[i] ?? zero(), h.get(k)?.[i] ?? zero(), i, a);
          await ecrire(tenant.id, a, sc, e, ax, k, i, b.map((x) => Math.round(x * c)));
        }
      }
    }
  }
  await journal(tenant.id, user, `Prévisionnel ${a} : objectifs ${axe} générés depuis l'historique (${pct >= 0 ? "+" : ""}${pct} %)`);
  fini(`/app/parametres/previsionnel?annee=${a}&scenario=${sc}&etab=${cible === "*" ? etabs[0] : cible}&axe=${axe}&ok=${encodeURIComponent("Objectifs générés depuis l'historique")}`);
}

/** Écrit les scénarios prudent et optimiste à partir du réaliste (coefficients des réglages). */
export async function deriverScenarios(f: FormData) {
  const { user, tenant } = await requireManager();
  const a = annee(f);
  const cfg = configPrev(tenant.settings);
  const rows = await db.query.budgets.findMany({ where: and(eq(schema.budgets.tenantId, tenant.id), eq(schema.budgets.annee, a), eq(schema.budgets.scenario, "realiste")) });
  for (const r of rows) {
    for (const [sc, coef] of [["prudent", cfg.coefPrudent], ["optimiste", cfg.coefOptimiste]] as const) {
      await ecrire(tenant.id, a, sc, r.etablissement, r.axe, r.cle, r.indicateur, r.mois.map((x) => Math.round(x * (1 + coef / 100))));
    }
  }
  await journal(tenant.id, user, `Prévisionnel ${a} : scénarios prudent (${cfg.coefPrudent} %) et optimiste (+${cfg.coefOptimiste} %) calculés`);
  fini(`/app/parametres/previsionnel?annee=${a}&scenario=prudent&etab=${str(f, "etab")}&axe=${str(f, "axe") || "global"}&ok=${encodeURIComponent("Scénarios prudent et optimiste calculés à partir du réaliste")}`);
}

/** Copie les objectifs d'un établissement vers un autre (même scénario, même axe). */
export async function copierEtablissement(f: FormData) {
  const { user, tenant } = await requireManager();
  const a = annee(f), sc = str(f, "scenario"), de = str(f, "de"), vers = str(f, "etab"), axe = str(f, "axe") || "global";
  const rows = await db.query.budgets.findMany({ where: and(eq(schema.budgets.tenantId, tenant.id), eq(schema.budgets.annee, a), eq(schema.budgets.scenario, sc), eq(schema.budgets.etablissement, de), eq(schema.budgets.axe, axe)) });
  for (const r of rows) await ecrire(tenant.id, a, sc, vers, axe, r.cle, r.indicateur, r.mois);
  await journal(tenant.id, user, `Prévisionnel ${a} : objectifs de ${de} copiés vers ${vers}`);
  fini(`/app/parametres/previsionnel?annee=${a}&scenario=${sc}&etab=${vers}&axe=${axe}&ok=${encodeURIComponent(`${rows.length} ligne(s) copiée(s)`)}`);
}

/** Efface les objectifs d'un scénario, d'un établissement et d'un axe. */
export async function effacerObjectifs(f: FormData) {
  const { user, tenant } = await requireManager();
  const a = annee(f), sc = str(f, "scenario"), etab = str(f, "etab"), axe = str(f, "axe") || "global";
  await db.delete(schema.budgets).where(and(eq(schema.budgets.tenantId, tenant.id), eq(schema.budgets.annee, a), eq(schema.budgets.scenario, sc), eq(schema.budgets.etablissement, etab), eq(schema.budgets.axe, axe)));
  await journal(tenant.id, user, `Prévisionnel ${a} (${sc}, ${etab}, ${axe}) : objectifs effacés`);
  fini(`/app/parametres/previsionnel?annee=${a}&scenario=${sc}&etab=${etab}&axe=${axe}&ok=${encodeURIComponent("Objectifs effacés")}`);
}

// ---------- Charges ----------
export async function enregistrerCharge(f: FormData) {
  const { user, tenant } = await requireManager();
  const id = str(f, "id");
  const libelle = str(f, "libelle").slice(0, 80);
  const categorie = CATEGORIES_CHARGES.includes(str(f, "categorie")) ? str(f, "categorie") : "Autres charges";
  if (!libelle) redirect(`/app/parametres/previsionnel/charges?${id ? `id=${id}&` : "nouvelle=1&"}err=libelle`);
  const nature = str(f, "nature") === "variable" ? "variable" : "fixe";
  const vals = {
    libelle, categorie, nature,
    montantCents: Math.round(num(f.get("montant")) * 100),
    pct: Math.max(0, Math.min(100, num(f.get("pct")))),
    periodicite: PERIODICITES[str(f, "periodicite")] ? str(f, "periodicite") : "mensuel",
    moisDebut: /^\d{4}-\d{2}$/.test(str(f, "moisDebut")) ? str(f, "moisDebut") : null,
    moisFin: /^\d{4}-\d{2}$/.test(str(f, "moisFin")) ? str(f, "moisFin") : null,
    tvaRate: Math.round(num(f.get("tva")) * 100),
    etablissement: str(f, "etablissement"),
    actif: f.get("actif") === "on",
    note: str(f, "note").slice(0, 300) || null,
  };
  if (id) await db.update(schema.charges).set(vals).where(and(eq(schema.charges.id, id), eq(schema.charges.tenantId, tenant.id)));
  else await db.insert(schema.charges).values({ tenantId: tenant.id, ...vals });
  await journal(tenant.id, user, `Prévisionnel : charge « ${libelle} » ${id ? "modifiée" : "créée"}`);
  fini(`/app/parametres/previsionnel/charges?ok=${encodeURIComponent(`Charge « ${libelle} » enregistrée`)}`);
}

export async function supprimerCharge(f: FormData) {
  const { user, tenant } = await requireManager();
  const id = str(f, "id");
  await db.delete(schema.charges).where(and(eq(schema.charges.id, id), eq(schema.charges.tenantId, tenant.id)));
  await journal(tenant.id, user, "Prévisionnel : charge supprimée");
  fini(`/app/parametres/previsionnel/charges?ok=${encodeURIComponent("Charge supprimée")}`);
}

/** Ajoute les charges types (montants à compléter) qui n'existent pas encore. */
export async function chargesTypes() {
  const { user, tenant } = await requireManager();
  const ex = new Set((await db.query.charges.findMany({ where: eq(schema.charges.tenantId, tenant.id), columns: { libelle: true } })).map((c) => c.libelle));
  const n = CHARGES_TYPES.filter((c) => !ex.has(c.libelle));
  if (n.length) await db.insert(schema.charges).values(n.map((c) => ({ tenantId: tenant.id, libelle: c.libelle, categorie: c.categorie, nature: c.nature, pct: c.pct ?? 0, periodicite: c.periodicite ?? "mensuel", tvaRate: c.tvaRate ?? 0 })));
  await journal(tenant.id, user, `Prévisionnel : ${n.length} charge(s) type ajoutée(s)`);
  fini(`/app/parametres/previsionnel/charges?ok=${encodeURIComponent(`${n.length} charge(s) type ajoutée(s) : complète les montants`)}`);
}

/** Suivi du réel des charges : grille charge × mois ; « reprendre » copie le prévu d'un mois. */
export async function enregistrerChargesReelles(f: FormData) {
  const { user, tenant } = await requireManager();
  const a = annee(f);
  const ids = f.getAll("charge").map(String);
  const charges = ids.length ? await db.query.charges.findMany({ where: and(eq(schema.charges.tenantId, tenant.id), inArray(schema.charges.id, ids)) }) : [];
  const ok = new Set(charges.map((c) => c.id));
  let n = 0;
  for (const id of ids) {
    if (!ok.has(id)) continue;
    for (let m = 0; m < 12; m++) {
      const brut = String(f.get(`r_${id}_${m}`) ?? "").trim();
      const mois = `${a}-${String(m + 1).padStart(2, "0")}`;
      if (!brut) {
        await db.delete(schema.chargesReelles).where(and(eq(schema.chargesReelles.tenantId, tenant.id), eq(schema.chargesReelles.chargeId, id), eq(schema.chargesReelles.mois, mois)));
        continue;
      }
      const montantCents = Math.round(num(brut) * 100);
      await db.insert(schema.chargesReelles).values({ tenantId: tenant.id, chargeId: id, mois, montantCents }).onConflictDoUpdate({
        target: [schema.chargesReelles.tenantId, schema.chargesReelles.chargeId, schema.chargesReelles.mois], set: { montantCents, updatedAt: new Date() },
      });
      n++;
    }
  }
  await journal(tenant.id, user, `Prévisionnel ${a} : charges réelles enregistrées (${n} montant(s))`);
  fini(`/app/parametres/previsionnel/charges-reelles?annee=${a}&ok=${encodeURIComponent("Charges réelles enregistrées")}`);
}

export async function enregistrerReglagesPrev(f: FormData) {
  const { user, tenant } = await requireManager();
  const s = structuredClone(tenant.settings);
  s.company ??= {};
  const borne = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
  s.company.previsionnel = {
    coefPrudent: -Math.abs(borne(num(f.get("coefPrudent")), -90, 90)),
    coefOptimiste: Math.abs(borne(num(f.get("coefOptimiste")), -200, 200)),
    seuilAlerte: borne(num(f.get("seuilAlerte")), 1, 100),
    tresoInitialeCents: Math.round(num(f.get("tresoInitiale")) * 100),
    tvaVentes: Math.round(borne(num(f.get("tvaVentes")), 0, 30) * 100),
    tvaAchats: Math.round(borne(num(f.get("tvaAchats")), 0, 30) * 100),
    delaiFournisseurs: borne(Math.round(num(f.get("delaiFournisseurs"))), 0, 120),
    delaiClientsNegoce: borne(Math.round(num(f.get("delaiClientsNegoce"))), 0, 120),
    couverture: borne(Math.round(num(f.get("couverture"))), 7, 180),
  };
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  await journal(tenant.id, user, "Prévisionnel : réglages enregistrés");
  fini("/app/parametres/previsionnel/reglages?ok=1");
}

// ---------- Scénarios personnalisés ----------
/** Crée ou modifie un scénario personnalisé (hypothèses sur le scénario de base). */
export async function enregistrerScenario(f: FormData) {
  const { user, tenant } = await requireManager();
  const s = structuredClone(tenant.settings);
  s.company ??= {};
  const liste = scenariosPerso(s);
  const key = str(f, "key") || `s_${Date.now().toString(36)}`;
  const label = str(f, "label").slice(0, 40);
  if (!label) redirect("/app/parametres/previsionnel/reglages?err=nom#scenarios");
  const base = str(f, "base");
  const bases = new Set(["prudent", "realiste", "optimiste", ...liste.filter((x) => x.key !== key).map((x) => x.key)]);
  const sc: ScenarioPerso = {
    key, label, base: bases.has(base) ? base : "realiste",
    coefCa: num(f.get("coefCa")), coefAchats: str(f, "coefAchats") ? num(f.get("coefAchats")) : num(f.get("coefCa")), coefCharges: num(f.get("coefCharges")),
    categorie: CATEGORIES_CHARGES.includes(str(f, "categorie")) ? str(f, "categorie") : "", coefCategorie: num(f.get("coefCategorie")),
    suppLibelle: str(f, "suppLibelle").slice(0, 60), suppCategorie: CATEGORIES_CHARGES.includes(str(f, "suppCategorie")) ? str(f, "suppCategorie") : "Autres charges",
    suppCents: Math.round(num(f.get("supp")) * 100), suppDebut: /^\d{4}-\d{2}$/.test(str(f, "suppDebut")) ? str(f, "suppDebut") : "", note: str(f, "note").slice(0, 200),
  };
  s.company.previsionnelScenarios = liste.some((x) => x.key === key) ? liste.map((x) => (x.key === key ? sc : x)) : [...liste, sc];
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  await journal(tenant.id, user, `Prévisionnel : scénario « ${label} » enregistré`);
  fini(`/app/parametres/previsionnel/reglages?ok=${encodeURIComponent(`Scénario « ${label} » enregistré`)}#scenarios`);
}

/** Duplique un scénario (le sien ou un des trois de base) avec ses objectifs saisis. */
export async function dupliquerScenario(f: FormData) {
  const { user, tenant } = await requireManager();
  const src = str(f, "key");
  const s = structuredClone(tenant.settings);
  s.company ??= {};
  const liste = scenariosPerso(s);
  const p = liste.find((x) => x.key === src);
  const label = (str(f, "label") || `Copie de ${p?.label ?? src}`).slice(0, 40);
  const key = `s_${Date.now().toString(36)}`;
  const nv: ScenarioPerso = p ? { ...p, key, label } : { key, label, base: src, coefCa: 0, coefAchats: 0, coefCharges: 0, categorie: "", coefCategorie: 0, suppLibelle: "", suppCategorie: "Autres charges", suppCents: 0, suppDebut: "", note: "" };
  s.company.previsionnelScenarios = [...liste, nv];
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  const rows = await db.query.budgets.findMany({ where: and(eq(schema.budgets.tenantId, tenant.id), eq(schema.budgets.scenario, src)) });
  for (const r of rows) await ecrire(tenant.id, r.annee, key, r.etablissement, r.axe, r.cle, r.indicateur, r.mois);
  await journal(tenant.id, user, `Prévisionnel : scénario « ${label} » créé par copie (${rows.length} ligne(s) d'objectifs)`);
  fini(`/app/parametres/previsionnel/reglages?ok=${encodeURIComponent(`Scénario « ${label} » créé`)}&edit=${key}#scenarios`);
}

export async function supprimerScenario(f: FormData) {
  const { user, tenant } = await requireManager();
  const key = str(f, "key");
  const s = structuredClone(tenant.settings);
  s.company ??= {};
  const liste = scenariosPerso(s);
  const p = liste.find((x) => x.key === key);
  if (!p) redirect("/app/parametres/previsionnel/reglages#scenarios");
  // Les scénarios qui s'appuyaient sur lui repartent de sa propre base.
  s.company.previsionnelScenarios = liste.filter((x) => x.key !== key).map((x) => (x.base === key ? { ...x, base: p.base } : x));
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  await db.delete(schema.budgets).where(and(eq(schema.budgets.tenantId, tenant.id), eq(schema.budgets.scenario, key)));
  await journal(tenant.id, user, `Prévisionnel : scénario « ${p.label} » supprimé`);
  fini(`/app/parametres/previsionnel/reglages?ok=${encodeURIComponent(`Scénario « ${p.label} » supprimé`)}#scenarios`);
}
