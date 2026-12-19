import "server-only";
import { inflateRawSync } from "node:zlib";

// Lecture d'un fichier CSV (séparateur ; , ou tabulation) ou Excel .xlsx (première feuille), sans dépendance externe.

export function lireCsv(texte: string): string[][] {
  const t = texte.replace(/^﻿/, "");
  const premiere = t.split(/\r?\n/, 1)[0] ?? "";
  const compte = (c: string) => premiere.split(c).length - 1;
  const sep = [";", ",", "\t"].sort((a, b) => compte(b) - compte(a))[0];
  const lignes: string[][] = [];
  let cur = "", ligne: string[] = [], q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) {
      if (ch === '"' && t[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { ligne.push(cur.trim()); cur = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && t[i + 1] === "\n") i++;
      ligne.push(cur.trim()); cur = "";
      if (ligne.some((c) => c)) lignes.push(ligne);
      ligne = [];
    } else cur += ch;
  }
  ligne.push(cur.trim());
  if (ligne.some((c) => c)) lignes.push(ligne);
  return lignes;
}

/** Fichiers d'une archive zip (méthodes « stocké » et « deflate »). */
function dezipper(buf: Buffer): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("Fichier Excel illisible");
  const n = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let k = 0; k < n; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const methode = buf.readUInt16LE(p + 10), taille = buf.readUInt32LE(p + 20);
    const ln = buf.readUInt16LE(p + 28), le = buf.readUInt16LE(p + 30), lc = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const nom = buf.toString("utf8", p + 46, p + 46 + ln);
    const debut = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
    const brut = buf.subarray(debut, debut + taille);
    out.set(nom, methode === 0 ? brut : inflateRawSync(brut));
    p += 46 + ln + le + lc;
  }
  return out;
}

const xmlTexte = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d))).replace(/&amp;/g, "&");
const colIndex = (ref: string) => { let n = 0; for (const c of ref.replace(/\d+/g, "")) n = n * 26 + (c.charCodeAt(0) - 64); return n - 1; };

export function lireXlsx(buf: Buffer): string[][] {
  const z = dezipper(buf);
  const partages: string[] = [];
  const ss = z.get("xl/sharedStrings.xml")?.toString("utf8") ?? "";
  for (const m of ss.matchAll(/<si>([\s\S]*?)<\/si>/g)) partages.push(xmlTexte([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join("")));
  const nomFeuille = [...z.keys()].filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort()[0];
  const feuille = nomFeuille ? z.get(nomFeuille)!.toString("utf8") : "";
  const lignes: string[][] = [];
  for (const r of feuille.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const ligne: string[] = [];
    for (const c of r[1].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1], corps = c[2] ?? "";
      const ref = /r="([A-Z]+\d+)"/.exec(attrs)?.[1];
      const type = /t="(\w+)"/.exec(attrs)?.[1];
      const v = /<v>([\s\S]*?)<\/v>/.exec(corps)?.[1] ?? "";
      let val = type === "s" ? partages[Number(v)] ?? "" : type === "inlineStr" ? xmlTexte([...corps.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join("")) : xmlTexte(v);
      if (type !== "s" && type !== "inlineStr" && type !== "str" && /^-?\d+\.\d{6,}$/.test(val)) val = String(Math.round(Number(val) * 1e6) / 1e6);
      const i = ref ? colIndex(ref) : ligne.length;
      while (ligne.length < i) ligne.push("");
      ligne[i] = val.trim();
    }
    if (ligne.some((x) => x)) lignes.push(ligne);
  }
  return lignes;
}

/** Lit un fichier envoyé : Excel (.xlsx) ou texte CSV. */
export async function lireTableur(f: File): Promise<string[][]> {
  const buf = Buffer.from(await f.arrayBuffer());
  if (buf.length > 5_000_000) throw new Error("Fichier trop volumineux (5 Mo au plus)");
  if (buf[0] === 0x50 && buf[1] === 0x4b) return lireXlsx(buf);
  if (/\.xls$/i.test(f.name)) throw new Error("Ancien format Excel (.xls) : enregistre le fichier en .xlsx ou en CSV");
  const utf8 = buf.toString("utf8");
  return lireCsv(utf8.includes("�") ? buf.toString("latin1") : utf8);
}
