import { FUSEAU } from "@/lib/fuseau";
import "server-only";
import { mkdir, readdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";
import { db, schema } from "@/db";
import { TABLES, lignes, texteCellule } from "@/lib/tables";
import { comptesFor } from "@/lib/societe";
import { totaux } from "@/lib/negoce";
import type { TenantSettings } from "@/lib/metiers";

export const echangesDisponibles = () => !process.env.VERCEL;
/** Dossier d'échange de l'entreprise sur le serveur (fichiers produits par les tâches planifiées). */
export const dossierEchanges = (tenantId: string) => path.join(process.env.ECHANGES_DOSSIER || path.join(process.cwd(), "data", "echanges"), tenantId);

const esc = (v: string) => (/[;"\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
export const csv = (rows: (string | number)[][]) => "﻿" + rows.map((r) => r.map((c) => esc(String(c))).join(";")).join("\r\n");
const num = (c: number) => (c / 100).toFixed(2).replace(".", ",");
const frDate = (iso: string) => iso.split("-").reverse().join("/");
const stamp = () => new Date().toLocaleString("sv-SE", { timeZone: FUSEAU }).slice(0, 16).replace(/[-: ]/g, "").replace(/^(\d{8})(\d{4})$/, "$1-$2");

export async function ecrireEchange(tenantId: string, prefixe: string, contenu: string) {
  if (!echangesDisponibles()) throw new Error("Dossier serveur indisponible sur cet hébergement");
  const dir = dossierEchanges(tenantId);
  await mkdir(dir, { recursive: true });
  const nom = `${prefixe.replace(/[^\w-]+/g, "_")}-${stamp()}.csv`;
  await writeFile(path.join(dir, nom), contenu, "utf8");
  return nom;
}
export async function listerEchanges(tenantId: string) {
  try {
    const dir = dossierEchanges(tenantId);
    const noms = (await readdir(dir)).filter((n) => n.endsWith(".csv"));
    const r = await Promise.all(noms.map(async (nom) => { const s = await stat(path.join(dir, nom)); return { nom, taille: s.size, date: s.mtime }; }));
    return r.sort((a, b) => b.date.getTime() - a.date.getTime()).slice(0, 100);
  } catch { return []; }
}
const sur = (tenantId: string, nom: string) => { if (!/^[\w.-]+\.csv$/.test(nom)) throw new Error("Nom invalide"); return path.join(dossierEchanges(tenantId), nom); };
export const lireEchange = (tenantId: string, nom: string) => readFile(sur(tenantId, nom));
export const supprimerEchange = (tenantId: string, nom: string) => unlink(sur(tenantId, nom)).catch(() => {});

/** Jeux de données exportables : les tables de la liste blanche d'Administration › Tables. */
export const JEUX = TABLES.filter((t) => t.nom !== "tenants" && t.nom !== "users").map((t) => ({ nom: t.nom, label: t.label }));
export async function csvJeu(tenantId: string, nom: string) {
  const t = TABLES.find((x) => x.nom === nom);
  if (!t) throw new Error(`Jeu de données inconnu : ${nom}`);
  const out: (string | number)[][] = [];
  let cols: string[] = [];
  for (let page = 1; page <= 10; page++) {
    const r = await lignes(t, tenantId, { page, taille: 5000 });
    if (page === 1) { cols = r.cols.map((c) => c.nom); out.push(cols); }
    for (const row of r.rows) out.push(cols.map((c) => texteCellule(row[c])));
    if (r.rows.length < 5000) break;
  }
  return { csv: csv(out), lignes: out.length - 1 };
}

/** Écritures comptables des factures et avoirs de vente négoce : client au débit, ventes HT et TVA au crédit (inverse pour un avoir). */
export async function ecrituresNegoce(tenantId: string, settings: TenantSettings, du: string, au: string) {
  const c = comptesFor(settings);
  const docs = await db.query.salesDocs.findMany({
    where: and(eq(schema.salesDocs.tenantId, tenantId), inArray(schema.salesDocs.type, ["facture", "avoir", "avoir_stock"]), gte(schema.salesDocs.date, du), lte(schema.salesDocs.date, au)),
    orderBy: [asc(schema.salesDocs.date), asc(schema.salesDocs.number)],
  });
  const prefixe: Record<string, string> = { facture: "F", avoir: "AV", avoir_stock: "AVS" };
  const rows: { date: string; compte: string; piece: string; libelle: string; debit: number; credit: number }[] = [];
  for (const d of docs) {
    const t = totaux(d.lines, d.pied), piece = `${prefixe[d.type]}${String(d.number).padStart(5, "0")}`, av = d.type !== "facture";
    const ligne = (compte: string, libelle: string, montant: number, debitSide: boolean) => {
      if (!montant) return;
      const deb = av ? !debitSide : debitSide;
      rows.push({ date: d.date, compte, piece, libelle, debit: deb ? montant : 0, credit: deb ? 0 : montant });
    };
    const taux = t.parTaux;
    const reste = t.ttc - taux.reduce((s, [, x]) => s + x.base + x.tva, 0);
    ligne(c.clientDivers, d.customerName, t.ttc, true);
    taux.forEach(([r, x], i) => {
      ligne(c.ventes[r] || "707000", `${d.customerName} - HT ${(r / 100).toLocaleString("fr-FR")} %`, x.base + (i === 0 ? reste : 0), false);
      ligne(c.tva[r] || "445710", `${d.customerName} - TVA ${(r / 100).toLocaleString("fr-FR")} %`, x.tva, false);
    });
    if (!taux.length) ligne(c.ventes[0] || "707000", d.customerName, t.ttc, false);
  }
  return { journal: c.journal, rows, csv: csv([["Date", "Journal", "Compte", "Pièce", "Libellé", "Débit", "Crédit"], ...rows.map((r) => [frDate(r.date), c.journal, r.compte, r.piece, r.libelle, num(r.debit), num(r.credit)])]) };
}
