"use server";

import { rattacherVendeur } from "@/lib/vendeurs";
import { codeServeurValide } from "@/lib/code-serveur";
import { tvaDossier } from "@/lib/tva";
import { reglesDoublons, trouverDoublons } from "@/lib/doublons";

import { enregistrerRapport, lienRapport } from "@/lib/rapports";

import { etablissementsFor, soc, comptesFor, padCompte } from "@/lib/societe";
import { tauxProposes, tvaDossier as tvaDuDossier } from "@/lib/tva";
import { sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { parseEuros } from "@/lib/money";
import { DROITS, LISTES, LISTES_ARTICLES, SOCIETE_BASE, findRubrique, formatClient, type DroitKey, type ListeArticleKey, type ListeKey, MAX_DIMENSIONS, grillesFor, masquesFor } from "@/lib/societe";
import { exemplePretAPorter } from "@/lib/declinaisons";
import { readValues, type ValueItem } from "@/lib/valeurs";
import { codesExistants, codeAuxFinal, confArticle, confClient, prochainsCodesArticles, prochainsCodesClients } from "@/lib/codes";
import type { TenantSettings } from "@/lib/metiers";
import { usageFamillesComptables } from "@/lib/familles-comptables";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

async function saveSettings(slug: string, label: string, mutate: (s: TenantSettings) => void, extra = "") {
  const { user, tenant } = await requireManager();
  const s = structuredClone(tenant.settings);
  s.company ??= {};
  mutate(s);
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Paramètres société modifiés : ${label}` });
  revalidatePath("/app", "layout");
  redirect(`${SOCIETE_BASE}/${slug}?ok=1${extra}`);
}

/** Enregistre une rubrique décrite dans SOCIETE_TREE (formulaire générique). */
export async function saveRubrique(f: FormData) {
  const slug = str(f, "slug");
  const found = findRubrique(slug);
  if (!found || found.rub.kind !== "form") redirect(SOCIETE_BASE + "/coordonnees");
  if (slug === "clients") {
    // Longueur des codes : entre 3 et 10 chiffres ; une fois des codes créés, elle ne peut qu'augmenter, avec confirmation.
    const { tenant } = await requireManager();
    const exist = await codesExistants(tenant.id);
    let change = false;
    for (const [cle, def, n] of [["longueur", 6, exist.client], ["longueurF", 4, exist.fournisseur]] as const) {
      const v = Math.round(Number(str(f, cle).replace(",", ".")) || 0);
      const cur = Math.round(Number(soc(tenant.settings, "clients", cle) ?? def)) || def;
      if (v < 3 || v > 10) redirect(`${SOCIETE_BASE}/clients?err=longueur-borne`);
      if (n > 0 && v < cur) redirect(`${SOCIETE_BASE}/clients?err=longueur-baisse`);
      if (n > 0 && v > cur) change = true;
    }
    if (change && f.get("confirmLongueur") !== "on") redirect(`${SOCIETE_BASE}/clients?err=longueur-confirm`);
  }
  if (slug === "stock") {
    // Seuil maxi : 0 = aucun ; sinon strictement au-dessus du seuil bas.
    const bas = Number(str(f, "seuilAlerte").replace(",", ".")) || 0;
    const maxi = Number(str(f, "seuilMaxi").replace(",", ".")) || 0;
    if (maxi < 0 || (maxi > 0 && maxi <= bas)) redirect(`${SOCIETE_BASE}/stock?err=seuil-maxi`);
  }
  await saveSettings(slug, found.rub.label, (s) => {
    const out: Record<string, string | number | boolean> = {};
    for (const fl of found.rub.fields ?? []) {
      if (fl.type === "bool") out[fl.key] = f.get(fl.key) === "on";
      else if (fl.type === "number") out[fl.key] = Number(str(f, fl.key).replace(",", ".")) || 0;
      else out[fl.key] = str(f, fl.key).slice(0, fl.type === "textarea" ? 2000 : 200);
    }
    s.company![slug] = out;
  });
}

export async function saveCoordonnees(f: FormData) {
  const { tenant } = await requireManager();
  const name = str(f, "name") || tenant.name;
  if (name !== tenant.name) await db.update(schema.tenants).set({ name }).where(eq(schema.tenants.id, tenant.id));
  await saveSettings("coordonnees", "Coordonnées", (s) => {
    s.shop = {
      legalName: str(f, "legalName"), address: str(f, "address"), zip: str(f, "zip"), city: str(f, "city"),
      phone: str(f, "phone"), siret: str(f, "siret"), vatNumber: str(f, "vatNumber"),
    };
    s.company!.coordonnees = {
      forme: str(f, "forme"), capital: str(f, "capital"), rcs: str(f, "rcs"), naf: str(f, "naf"),
      email: str(f, "email"), web: str(f, "web"), pays: str(f, "pays"),
      code: str(f, "code"), address2: str(f, "address2"), address3: str(f, "address3"), division: str(f, "division"),
      fax: str(f, "fax"), contact: str(f, "contact"), texteJuridique: str(f, "texteJuridique"),
    };
  });
}

/** Réglages du FEC (Administration > Comptabilité > FEC) : codes de journaux et comptes par défaut des achats, de la banque et de l'attente. */
export async function saveFec(f: FormData) {
  const j = (k: string, d: string) => (str(f, k).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3) || d);
  const a = (k: string, d: string) => (str(f, k).replace(/\s/g, "").replace(/\D/g, "").slice(0, 10) || d);
  await saveSettings("fec", "FEC", (s) => {
    (s.company as Record<string, unknown>).fec = { journalVE: j("journalVE", "VE"), journalVN: j("journalVN", "VN"), journalHA: j("journalHA", "HA"), journalBQ: j("journalBQ", "BQ"), journalOD: j("journalOD", "OD"),
      compteAchat: a("compteAchat", "607000"), compteTvaAchat: a("compteTvaAchat", "445660"), compteBanque: a("compteBanque", "512000"), compteAttente: a("compteAttente", "471000"), compteAcompte: a("compteAcompte", "419100") };
  });
}

export async function saveComptes(f: FormData) {
  const { tenant } = await requireManager();
  const s0 = tenant.settings;
  // Longueur des comptes : 6 à 10 chiffres ; une fois fixée elle ne peut qu'augmenter, avec confirmation.
  const courante = comptesFor(s0).longueur;
  const L = Math.round(Number(str(f, "longueur"))) || courante;
  if (L < 6 || L > 10) redirect(`${SOCIETE_BASE}/comptes?err=compte-borne`);
  if (L < courante) redirect(`${SOCIETE_BASE}/comptes?err=compte-baisse`);
  if (L > courante && f.get("confirmLongueur") !== "on") redirect(`${SOCIETE_BASE}/comptes?err=compte-confirm`);
  for (const [k, v] of f.entries()) if (/^(clientDivers|ecartPlus|ecartMoins|collectif.*|v_.*|t_.*|r_.*)$/.test(k) && /^\d+$/.test(String(v).trim()) && String(v).trim().length > L) redirect(`${SOCIETE_BASE}/comptes?err=compte-long`);
  if (L > courante) {
    // Les comptes des familles comptables sont complétés de zéros à droite.
    const T = schema.famillesComptables;
    for (const fam of await db.select().from(T).where(eq(T.tenantId, tenant.id)))
      await db.update(T).set({ compteVente: padCompte(fam.compteVente ?? "", L), compteAchat: padCompte(fam.compteAchat ?? "", L), compteTvaVente: padCompte(fam.compteTvaVente ?? "", L), compteTvaAchat: padCompte(fam.compteTvaAchat ?? "", L), compteStock: padCompte(fam.compteStock ?? "", L) }).where(eq(T.id, fam.id));
  }
  await saveSettings("comptes", "Comptes comptables", (s) => {
    const acc = (k: string) => padCompte(str(f, k).replace(/\s/g, "").slice(0, 12), L);
    s.company!.comptes = {
      longueur: L,
      journal: str(f, "journal").replace(/\s/g, "").toUpperCase().slice(0, 12) || "VE",
      clientDivers: acc("clientDivers"),
      ecartPlus: acc("ecartPlus"),
      ecartMoins: acc("ecartMoins"),
      ventes: Object.fromEntries(s0.vatRates.map((r) => [r, acc(`v_${r}`)])),
      tva: Object.fromEntries(s0.vatRates.map((r) => [r, acc(`t_${r}`)])),
      reglements: Object.fromEntries(s0.paymentMethods.map((m) => [m, acc(`r_${m}`)])),
      auxAuto: f.get("auxAuto") === "on",
      collectifClient: acc("collectifClient") || "411000",
      collectifFournisseur: acc("collectifFournisseur") || "401000",
      auxPrefixeClient: acc("auxPrefixeClient").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6),
      auxPrefixeFournisseur: acc("auxPrefixeFournisseur").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6),
      auxLongueur: Math.min(10, Math.max(3, Math.round(Number(str(f, "auxLongueur"))) || 6)),
    };
  });
}

export async function saveEtablissements(f: FormData) {
  await saveSettings("etablissements", "Établissements et dépôts", (s) => {
    const etabs = f.getAll("e_code").map((c, i) => ({
      code: String(c).trim().toUpperCase().slice(0, 8),
      name: String(f.getAll("e_name")[i] ?? "").trim().slice(0, 60),
      address: String(f.getAll("e_address")[i] ?? "").trim().slice(0, 120),
      zip: String(f.getAll("e_zip")[i] ?? "").trim().slice(0, 10),
      city: String(f.getAll("e_city")[i] ?? "").trim().slice(0, 60),
      siret: String(f.getAll("e_siret")[i] ?? "").trim().slice(0, 20),
    })).filter((e) => e.code && e.name);
    const codes = new Set(etabs.map((e) => e.code));
    const depots = f.getAll("d_code").map((c, i) => ({
      code: String(c).trim().toUpperCase().slice(0, 8),
      name: String(f.getAll("d_name")[i] ?? "").trim().slice(0, 60),
      etablissement: String(f.getAll("d_etab")[i] ?? ""),
    })).filter((d) => d.code && d.name).map((d) => ({ ...d, etablissement: codes.has(d.etablissement) ? d.etablissement : etabs[0]?.code ?? "" }));
    const avantE = new Map(etablissementsFor(s).etablissements.map((e) => [e.code, e]));
    s.company!.etablissements = etabs.map((e) => ({ ...avantE.get(e.code), ...e })); // garde le reste de la fiche
    s.company!.depots = depots;
  });
}

export async function saveListes(f: FormData) {
  await saveSettings("listes-clients", "Listes de choix (clients)", (s) => {
    const items = { ...(s.company!.listesItems ?? {}) } as Record<string, ValueItem[]>;
    for (const k of Object.keys(LISTES) as ListeKey[]) if (f.has(`${k}__label`) || f.get(`present_${k}`)) items[`c_${k}`] = readValues(f, k, 200);
    s.company!.listesItems = items;
  });
}

export async function saveListesArticles(f: FormData) {
  await saveSettings("listes-articles", "Listes de choix (articles)", (s) => {
    const items = { ...(s.company!.listesItems ?? {}) } as Record<string, ValueItem[]>;
    for (const k of Object.keys(LISTES_ARTICLES) as ListeArticleKey[]) if (f.has(`${k}__label`) || f.get(`present_${k}`)) items[`a_${k}`] = readValues(f, k);
    s.company!.listesItems = items;
  });
}


export async function saveDimensions(f: FormData) {
  await saveSettings("dimensions", "Grilles et dimensions", (s) => {
    const nb = Math.min(MAX_DIMENSIONS, Math.max(1, Number(f.get("nb")) || MAX_DIMENSIONS));
    s.company!.dimensions = { actif: f.get("actif") === "on", nb, noms: Array.from({ length: MAX_DIMENSIONS }, (_, i) => str(f, `nom${i}`).slice(0, 30)) };
    const codes = f.getAll("g_code").map(String);
    const idx = f.getAll("g_idx").map(String);
    const seen = new Set<string>();
    s.company!.grilles = codes
      .map((c, i) => {
        const items = readValues(f, `gv${idx[i]}`, 100).map((x) => ({ ...x, label: x.label.slice(0, 30) }));
        return {
          code: c.trim().toUpperCase().replace(/\s+/g, "_").slice(0, 16),
          label: String(f.getAll("g_label")[i] ?? "").trim().slice(0, 60),
          dim: Math.min(MAX_DIMENSIONS, Math.max(1, Number(f.getAll("g_dim")[i]) || 1)),
          items,
          values: items.filter((x) => x.active).map((x) => x.label),
        };
      })
      .filter((g) => g.code && g.items.length && !seen.has(g.code) && seen.add(g.code))
      .map((g) => ({ ...g, label: g.label || g.code }));
  });
}

/** Page « Masque de dimension » : n'enregistre que les masques ; les grilles valides sont celles de la page (champ vg = CODE:dimension). */
export async function saveMasques(f: FormData) {
  await saveSettings("masques", "Masques de dimensions", (s) => {
    const valid = new Map(f.getAll("vg").map(String).map((v) => [v.split(":")[0], Number(v.split(":")[1]) || 1] as [string, number]));
    const idx = f.getAll("m_idx").map(String);
    const mseen = new Set<string>();
    s.company!.masques = f.getAll("m_code").map((c, i) => {
      const dims = new Set<number>();
      const grilles = f.getAll(`m${idx[i]}_g`).map(String).filter((g) => valid.has(g) && !dims.has(valid.get(g)!) && dims.add(valid.get(g)!)).slice(0, MAX_DIMENSIONS);
      const code = String(c).trim().toUpperCase().replace(/\s+/g, "_").slice(0, 16);
      return { code, label: String(f.getAll("m_label")[i] ?? "").trim().slice(0, 60) || code, grilles };
    }).filter((m) => m.code && m.grilles.length && !mseen.has(m.code) && mseen.add(m.code));
  });
}

export async function creerExemplePAP() {
  const { user, tenant } = await requireManager();
  // Les grilles du jeu d'exemple doivent exister et les dimensions être actives.
  const s = structuredClone(tenant.settings);
  s.company ??= {};
  const grilles = grillesFor(s, "detail");
  for (const g of grillesFor({ company: {} } as TenantSettings, "detail")) if (!grilles.some((x) => x.code === g.code)) grilles.push(g);
  s.company.grilles = grilles;
  const masques = masquesFor(s, "detail");
  for (const m of masquesFor({ company: {} } as TenantSettings, "detail")) if (!masques.some((x) => x.code === m.code)) masques.push(m);
  s.company.masques = masques;
  s.company.dimensions = { ...(s.company.dimensions ?? {}), actif: true };
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  const n = await exemplePretAPorter(tenant.id, user.id, user.name);
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Jeu d'exemple prêt-à-porter : ${n} articles dimensionnés créés` });
  revalidatePath("/app", "layout");
  redirect(`${SOCIETE_BASE}/dimensions?ok=1&exemple=${n}`);
}

export async function saveDroits(f: FormData) {
  await saveSettings("utilisateurs", "Droits des vendeurs", (s) => {
    s.company!.droits = Object.fromEntries((Object.keys(DROITS) as DroitKey[]).map((k) => [k, f.get(k) === "on"]));
  });
}

// ---- Utilisateurs ----
/** Gestion des doublons (GYL 11 déc.) : commercial ou utilisateur portant le même nom qu'un autre, signalé après l'enregistrement. */
async function doublonUtilisateur(tenant: { id: string; settings: TenantSettings }, id: string, name: string) {
  const regles = reglesDoublons(tenant.settings);
  if (!regles.actif) return "";
  const us = await db.query.users.findMany({ where: eq(schema.users.tenantId, tenant.id), columns: { id: true, name: true, email: true } });
  const d = trouverDoublons({ id, nom: name }, us.map((u) => ({ id: u.id, libelle: u.name, nom: u.name, email: u.email })), { ...regles, email: false });
  return d.length ? `&doublon=${encodeURIComponent(d.map((x) => `« ${x.libelle} »`).join(", "))}` : "";
}

export async function addUser(f: FormData) {
  const { user, tenant } = await requireManager();
  const email = str(f, "email").toLowerCase();
  const name = str(f, "name");
  const password = String(f.get("password") ?? "");
  if (!email || !name || password.length < 10) redirect(`${SOCIETE_BASE}/utilisateurs?err=champs`);
  const exists = await db.query.users.findFirst({ where: eq(schema.users.email, email) });
  if (exists) redirect(`${SOCIETE_BASE}/utilisateurs?err=email`);
  const role = f.get("role") === "gerant" ? "gerant" : "vendeur";
  const [nu] = await db.insert(schema.users).values({ tenantId: tenant.id, email, name, passwordHash: await bcrypt.hash(password, 10), role }).returning({ id: schema.users.id });
  await rattacherVendeur(tenant.id, { id: nu.id, name, active: true }, String(f.get("vendeurId") ?? ""));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "equipe", message: `Utilisateur créé : ${name} (${role === "gerant" ? "gérant" : "vendeur"})` });
  revalidatePath("/app", "layout");
  redirect(`${SOCIETE_BASE}/utilisateurs?ok=1${await doublonUtilisateur(tenant, nu.id, name)}`);
}

export async function updateUser(f: FormData) {
  const { user, tenant } = await requireManager();
  const id = str(f, "id");
  const target = await db.query.users.findFirst({ where: and(eq(schema.users.id, id), eq(schema.users.tenantId, tenant.id)) });
  if (!target) redirect(`${SOCIETE_BASE}/utilisateurs`);
  const self = id === user.id;
  const role = self ? target.role : f.get("role") === "gerant" ? "gerant" : "vendeur";
  const active = self ? true : f.get("active") === "on";
  const password = String(f.get("password") ?? "");
  if (password && password.length < 10) redirect(`${SOCIETE_BASE}/utilisateurs?err=mdp`);
  const pin = String(f.get("pin") ?? "").trim();
  if (pin && !codeServeurValide(pin)) redirect(`${SOCIETE_BASE}/utilisateurs?err=pin`);
  await db
    .update(schema.users)
    .set({ name: str(f, "name") || target.name, role, active, ...(password ? { passwordHash: await bcrypt.hash(password, 10) } : {}), ...(pin ? { pinHash: await bcrypt.hash(pin, 10) } : f.get("pinRetirer") === "on" ? { pinHash: null } : {}) })
    .where(eq(schema.users.id, id));
  if (f.get("vendeurId") !== null) await rattacherVendeur(tenant.id, { id, name: str(f, "name") || target.name, active }, String(f.get("vendeurId")));
  const changes = [
    role !== target.role && `rôle ${role === "gerant" ? "gérant" : "vendeur"}`,
    active !== target.active && (active ? "réactivé" : "désactivé"),
    password && "mot de passe changé",
    pin && "code serveur défini",
    !pin && f.get("pinRetirer") === "on" && "code serveur retiré",
  ].filter(Boolean);
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "equipe", message: `Utilisateur modifié : ${target.name}${changes.length ? ` (${changes.join(", ")})` : ""}` });
  revalidatePath("/app", "layout");
  redirect(`${SOCIETE_BASE}/utilisateurs?ok=1${await doublonUtilisateur(tenant, id, str(f, "name") || target.name)}`);
}

// ---- Import CSV ----
function parseCsv(text: string): Record<string, string>[] {
  const rows = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  if (rows.length < 2) return [];
  const sep = (rows[0].match(/;/g)?.length ?? 0) >= (rows[0].match(/,/g)?.length ?? 0) ? ";" : ",";
  const split = (line: string) => {
    const out: string[] = [];
    let cur = "", q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) {
        if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') q = false;
        else cur += ch;
      } else if (ch === '"') q = true;
      else if (ch === sep) { out.push(cur); cur = ""; }
      else cur += ch;
    }
    out.push(cur);
    return out.map((x) => x.trim());
  };
  const norm = (h: string) => h.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  const head = split(rows[0]).map(norm);
  return rows.slice(1).map((r) => {
    const cells = split(r);
    return Object.fromEntries(head.map((h, i) => [h, cells[i] ?? ""]));
  });
}

export async function importData(f: FormData) {
  const { user, tenant } = await requireManager();
  const kind = str(f, "kind");
  const file = f.get("file");
  if (!(file instanceof File) || !file.size) redirect(`${SOCIETE_BASE}/import?err=fichier`);
  if (file.size > 2_000_000) redirect(`${SOCIETE_BASE}/import?err=taille`);
  const rows = parseCsv(await file.text()).slice(0, 5000);
  let created = 0, skipped = 0;
  // Rapport d'import (GYL 10 déc.) : lignes rejetées avec leur numéro dans le fichier et le motif.
  const rejets: [number, string, string][] = [];
  const crees: [number, string, string][] = [];
  const rejet = (i: number, nom: string, motif: string) => { skipped++; rejets.push([i + 2, nom, motif]); };
  if (kind === "articles") {
    const cats = await db.query.categories.findMany({ where: eq(schema.categories.tenantId, tenant.id) });
    const byName = new Map(cats.map((c) => [c.name.toLowerCase(), c.id]));
    const existing = await db.query.products.findMany({ where: eq(schema.products.tenantId, tenant.id), columns: { sku: true } });
    const skus = new Set(existing.map((p) => p.sku).filter(Boolean));
    // Code article : en mode automatique, les lignes sans référence reçoivent le code suivant.
    const autoArt = confArticle(tenant.settings).auto;
    const codesAuto = autoArt ? await prochainsCodesArticles(tenant.id, tenant.settings, rows.length) : [];
    for (const [i, r] of rows.entries()) {
      const name = (r.nom || r.libelle || r.designation || "").slice(0, 120);
      const price = parseEuros(r.prix_ttc || r.prix || "");
      const sku = (r.reference || r.code || "").slice(0, 40) || (autoArt ? codesAuto.shift() ?? null : null);
      if (!name) { rejet(i, sku ?? "", "Libellé manquant"); continue; }
      if (!sku) { rejet(i, name, "Code article manquant : un article ne peut pas être créé sans code"); continue; }
      if (!price) { rejet(i, name, "Prix de vente manquant ou nul"); continue; }
      if (sku && skus.has(sku)) { rejet(i, name, `Code ${sku} déjà utilisé`); continue; }
      const vatRaw = Number((r.tva || "").replace("%", "").replace(",", "."));
      const vat = Number.isFinite(vatRaw) && r.tva ? Math.round(vatRaw * 100) : tvaDossier(tenant.settings);
      let categoryId: string | null = null;
      const cat = (r.categorie || "").trim();
      if (cat) {
        categoryId = byName.get(cat.toLowerCase()) ?? null;
        if (!categoryId) {
          const [c] = await db.insert(schema.categories).values({ tenantId: tenant.id, name: cat.slice(0, 40), position: byName.size }).returning();
          byName.set(cat.toLowerCase(), c.id);
          categoryId = c.id;
        }
      }
      const stockRaw = (r.stock || "").replace(",", ".");
      await db.insert(schema.products).values({
        tenantId: tenant.id, name, sku, categoryId, priceCents: price,
        vatRate: tenant.settings.vatRates.includes(vat) ? vat : tvaDossier(tenant.settings),
        costCents: r.prix_achat ? parseEuros(r.prix_achat) : null,
        stock: tenant.settings.modules.stock && stockRaw !== "" && Number.isFinite(Number(stockRaw)) ? Number(stockRaw) : null,
        type: tenant.settings.productTypes[0],
      });
      if (sku) skus.add(sku);
      created++; crees.push([i + 2, sku ?? "", name]);
    }
  } else if (kind === "clients") {
    const codesCli = confClient(tenant.settings).auto ? await prochainsCodesClients(tenant.id, tenant.settings, rows.length) : null;
    const usedCli = new Set((await db.select({ c: schema.customers.code }).from(schema.customers).where(and(eq(schema.customers.tenantId, tenant.id), eq(schema.customers.type, "client")))).map((x) => x.c).filter(Boolean) as string[]);
    for (const [i, r] of rows.entries()) {
      const raw = { name: (r.nom || r.name || "").slice(0, 120), email: (r.email || r.e_mail || "").slice(0, 120) || null, phone: (r.telephone || r.tel || "").slice(0, 30) || null };
      if (!raw.name) { rejet(i, "", "Nom manquant"); continue; }
      const v = formatClient(tenant.settings, raw);
      const code = (r.code || "").slice(0, 20) || (codesCli ? codesCli.shift() ?? null : null);
      if (code && usedCli.has(code)) { rejet(i, v.name, `Code ${code} déjà utilisé`); continue; }
      if (code) usedCli.add(code);
      const rAux = await codeAuxFinal(tenant.id, tenant.settings, "client", code, (r.code_auxiliaire || r.auxiliaire || "").slice(0, 15));
      if (rAux.error) { rejet(i, v.name, rAux.error); continue; }
      await db.insert(schema.customers).values({ tenantId: tenant.id, code, name: v.name, email: v.email, phone: v.phone, notes: (r.notes || "").slice(0, 500) || null, profile: rAux.aux ? { codeAux: rAux.aux } : {} });
      created++; crees.push([i + 2, code ?? "", v.name]);
    }
  } else redirect(`${SOCIETE_BASE}/import`);
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "import", message: `Import ${kind} : ${created} créé(s), ${skipped} ignoré(s) — fichier ${file.name}` });
  revalidatePath("/app", "layout");
  const rapport = await enregistrerRapport(tenant.id, {
    titre: `Rapport d'import : ${kind === "articles" ? "articles" : "clients"}`, par: user.name,
    infos: [["Fichier", file.name], ["Type d'import", kind === "articles" ? "Articles" : "Clients"]],
    compteurs: [["Lignes lues", rows.length], ["Créées", created], ["Modifiées", 0], ["Ignorées", skipped]],
    sections: [
      { titre: "Lignes rejetées", colonnes: ["Ligne", kind === "articles" ? "Article" : "Client", "Motif"], num: [0], lignes: rejets },
      { titre: "Lignes créées", colonnes: ["Ligne", "Code", kind === "articles" ? "Article" : "Client"], num: [0], lignes: crees },
    ],
  });
  const retour = `${SOCIETE_BASE}/import?ok=1&crees=${created}&ignores=${skipped}&type=${kind}&rapport=${rapport}`;
  redirect(lienRapport(rapport, retour));
}

/** Familles comptables des articles : création, modification et suppression (refusée tant que des articles y sont rattachés). */
export async function saveFamillesComptables(f: FormData) {
  const { user, tenant } = await requireManager();
  const retour = `${SOCIETE_BASE}/familles-comptables`;
  const T = schema.famillesComptables;
  const ids = f.getAll("fc_id").map(String);
  const net = (k: string, i: number, max: number) => String(f.getAll(k)[i] ?? "").trim().slice(0, max);
  const longCompte = comptesFor(tenant.settings).longueur;
  const compte = (k: string, i: number) => padCompte(net(k, i, 12).replace(/\s/g, ""), longCompte);
  const existantes = new Map((await db.select().from(T).where(eq(T.tenantId, tenant.id))).map((x) => [x.id, x]));
  const usage = await usageFamillesComptables(tenant.id);
  const vus = new Set<string>();
  let faits = 0;
  const erreurs: string[] = [];
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const code = net("fc_code", i, 12).toUpperCase().replace(/[^A-Z0-9_-]/g, "");
    const label = net("fc_label", i, 60);
    const avant = id ? existantes.get(id) : undefined;
    if (id && f.get(`fc_del_${i}`) === "on" && avant) {
      if ((usage.get(avant.code) ?? 0) > 0) { erreurs.push(`${avant.code} : ${usage.get(avant.code)} article(s) y sont rattachés`); continue; }
      await db.delete(T).where(and(eq(T.id, id), eq(T.tenantId, tenant.id)));
      faits++; continue;
    }
    if (!id && !code && !label) continue;
    if (!code || !label) { erreurs.push("Code et libellé obligatoires"); continue; }
    if (vus.has(code)) { erreurs.push(`Code ${code} en double`); continue; }
    vus.add(code);
    const v = { code, label, compteVente: compte("fc_vente", i), compteAchat: compte("fc_achat", i), compteTvaVente: compte("fc_tvav", i), compteTvaAchat: compte("fc_tvaa", i), compteStock: f.getAll("fc_stock").length ? compte("fc_stock", i) : (avant?.compteStock ?? ""), active: f.get(`fc_actif_${i}`) === "on" };
    if (avant) {
      if (avant.code !== code && (usage.get(avant.code) ?? 0) > 0) { erreurs.push(`${avant.code} : le code ne peut plus changer, des articles y sont rattachés`); continue; }
      await db.update(T).set(v).where(and(eq(T.id, id), eq(T.tenantId, tenant.id)));
    } else {
      if ([...existantes.values()].some((x) => x.code === code)) { erreurs.push(`Le code ${code} existe déjà`); continue; }
      await db.insert(T).values({ ...v, tenantId: tenant.id });
    }
    faits++;
  }
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Familles comptables des articles : ${faits} ligne(s) enregistrée(s)` });
  revalidatePath("/app", "layout");
  redirect(`${retour}?${erreurs.length ? "erreur=" + encodeURIComponent(erreurs.join(" · ")) : "ok=1"}`);
}

/** Création rapide d'une famille comptable (depuis une fiche article ou une saisie). */
export async function creerFamilleComptable(data: { code: string; label: string; compteVente?: string; compteAchat?: string }): Promise<{ ok: true; code: string } | { ok: false; error: string }> {
  const { user, tenant } = await requireManager();
  const code = data.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 12);
  const label = data.label.trim().slice(0, 60);
  if (!code || !label) return { ok: false, error: "Code et libellé obligatoires" };
  const T = schema.famillesComptables;
  const deja = await db.query.famillesComptables.findFirst({ where: and(eq(T.tenantId, tenant.id), eq(T.code, code)), columns: { id: true } });
  if (deja) return { ok: false, error: `Le code ${code} existe déjà` };
  await db.insert(T).values({ tenantId: tenant.id, code, label, compteVente: (data.compteVente ?? "").replace(/\s/g, "").slice(0, 12), compteAchat: (data.compteAchat ?? "").replace(/\s/g, "").slice(0, 12) });
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Famille comptable ${code} « ${label} » créée` });
  revalidatePath("/app", "layout");
  return { ok: true, code };
}

/** TVA du dossier (GYL 19 déc.) : taux disponibles et taux du dossier, réunis dans Paramètres par défaut > Préférences. Même règle qu'avant : les articles qui avaient un autre taux le gardent (marqués « tva propre »), les autres prennent le nouveau. */
export async function saveTvaDossier(f: FormData) {
  const { user, tenant } = await requireManager();
  const s = structuredClone(tenant.settings);
  const rates = tauxProposes(s).filter((r) => f.get(`vr_${r}`) === "on");
  const choisi = Number(f.get("vatDefault"));
  if (!rates.length) redirect(`${SOCIETE_BASE}/preferences?err=tva-aucune`);
  const avant = tvaDuDossier(tenant.settings);
  const apres = rates.includes(choisi) ? choisi : rates.includes(avant) ? avant : rates[0];
  s.vatRates = rates.sort((a, b) => b - a);
  s.vatDefault = apres;
  await db.transaction(async (tx) => {
    await tx.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
    if (avant !== apres) {
      await tx.execute(sql`update products set profile = coalesce(profile, '{}'::jsonb) || '{"tvaPropre": true}'::jsonb where tenant_id = ${tenant.id} and vat_rate <> ${avant} and coalesce(profile ->> 'tvaPropre', '') <> 'true'`);
      await tx.execute(sql`update products set vat_rate = ${apres} where tenant_id = ${tenant.id} and coalesce(profile ->> 'tvaPropre', '') <> 'true'`);
    }
  });
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: avant !== apres ? `Paramètres modifiés : TVA du dossier ${avant / 100} % vers ${apres / 100} %` : "Paramètres modifiés : taux de TVA disponibles" });
  revalidatePath("/app", "layout");
  redirect(`${SOCIETE_BASE}/preferences?ok=1`);
}
