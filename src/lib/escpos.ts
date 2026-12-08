// Liaison directe avec une imprimante ticket ESC/POS depuis le navigateur (Chrome ou Edge) :
// WebSerial pour une imprimante série ou USB-série, WebUSB pour une imprimante USB.
// Le tiroir-caisse relié à l'imprimante s'ouvre par une impulsion (commande ESC p).
// Les imprimantes réseau et les services d'impression demandent un pont d'impression (à venir).
import type { Peripheriques } from "./metiers";

type Imp = Peripheriques["imprimante"];
type Tir = Peripheriques["tiroir"];

const ESC = 0x1b, GS = 0x1d;

// Jeux de caractères : numéro de table ESC t et correspondance des caractères accentués.
const CP850: Record<string, number> = {
  "Ç": 0x80, "ü": 0x81, "é": 0x82, "â": 0x83, "ä": 0x84, "à": 0x85, "ç": 0x87, "ê": 0x88, "ë": 0x89, "è": 0x8a, "ï": 0x8b, "î": 0x8c,
  "Ä": 0x8e, "É": 0x90, "ô": 0x93, "ö": 0x94, "û": 0x96, "ù": 0x97, "Ö": 0x99, "Ü": 0x9a, "×": 0x9e, "«": 0xae, "»": 0xaf,
  "Â": 0xb6, "À": 0xb7, "Ê": 0xd2, "Ë": 0xd3, "È": 0xd4, "Î": 0xd7, "Ï": 0xd8, "Ô": 0xe2, "Ù": 0xeb, "Û": 0xea, "°": 0xf8,
};
const TABLES: Record<Imp["charset"], { n: number; map: (ch: string) => number | null }> = {
  pc850: { n: 2, map: (ch) => CP850[ch] ?? null },
  pc858: { n: 19, map: (ch) => (ch === "€" ? 0xd5 : CP850[ch] ?? null) },
  wpc1252: { n: 16, map: (ch) => (ch === "€" ? 0x80 : ch === "œ" ? 0x9c : ch.charCodeAt(0) < 256 ? ch.charCodeAt(0) : null) },
};

function encode(text: string, charset: Imp["charset"]): number[] {
  const t = TABLES[charset] ?? TABLES.pc858;
  const out: number[] = [];
  const clean = text.replace(/[  ]/g, " ").replace(/[−–—]/g, "-").replace(/[’‘]/g, "'").replace(/œ/g, charset === "wpc1252" ? "œ" : "oe");
  for (const ch of clean) {
    const c = ch.charCodeAt(0);
    if (c < 128) out.push(c);
    else out.push(t.map(ch) ?? (ch.normalize("NFD").charCodeAt(0) < 128 ? ch.normalize("NFD").charCodeAt(0) : 0x3f));
  }
  return out;
}

/** Ligne de texte : « **gras** » si elle commence par **, « ^ » centré, « = » double hauteur. */
export function ticketBytes(lines: string[], imp: Imp, opts: { tiroir?: Tir | null; copies?: number } = {}): Uint8Array {
  const b: number[] = [];
  const copies = Math.max(1, Math.min(5, opts.copies ?? 1));
  if (opts.tiroir) b.push(...tiroirBytes(opts.tiroir));
  for (let i = 0; i < copies; i++) {
    b.push(ESC, 0x40, ESC, 0x74, (TABLES[imp.charset] ?? TABLES.pc858).n);
    for (let raw of lines) {
      let center = false, bold = false, big = false;
      for (;;) {
        if (raw.startsWith("^")) { center = true; raw = raw.slice(1); continue; }
        if (raw.startsWith("**")) { bold = true; raw = raw.slice(2); continue; }
        if (raw.startsWith("=")) { big = true; raw = raw.slice(1); continue; }
        break;
      }
      b.push(ESC, 0x61, center ? 1 : 0, ESC, 0x45, bold ? 1 : 0, GS, 0x21, big ? 0x01 : 0x00);
      b.push(...encode(raw, imp.charset), 0x0a);
    }
    b.push(ESC, 0x45, 0, GS, 0x21, 0, ESC, 0x61, 0, ESC, 0x64, 4);
    if (imp.coupe) b.push(GS, 0x56, 0x42, 0x00);
  }
  return new Uint8Array(b);
}

export function tiroirBytes(t: Tir): number[] {
  const on = Math.max(1, Math.min(255, Math.round((t.impulsion || 100) / 2)));
  return [ESC, 0x70, t.broche === 1 ? 1 : 0, on, 0xfa];
}

// ---- Liaison avec l'appareil (le choix du port est mémorisé par le navigateur de ce poste) ----
type Nav = Navigator & { serial?: any; usb?: any }; // eslint-disable-line @typescript-eslint/no-explicit-any

export function liaisonDirecte(imp: Imp) {
  return imp.connexion === "usb" || imp.connexion === "serie";
}
export function navigateurCompatible(imp: Imp): boolean {
  if (typeof navigator === "undefined") return false;
  const n = navigator as Nav;
  return imp.connexion === "serie" ? !!n.serial : imp.connexion === "usb" ? !!n.usb : false;
}

/** Demande à l'utilisateur de choisir l'imprimante (une fois par appareil). */
export async function associer(imp: Imp): Promise<string> {
  const n = navigator as Nav;
  if (imp.connexion === "serie") {
    if (!n.serial) throw new Error("Ce navigateur ne gère pas les ports série : utilise Chrome ou Edge sur ordinateur.");
    const port = await n.serial.requestPort();
    const i = port.getInfo?.() ?? {};
    return i.usbVendorId ? `Port série (USB ${hex(i.usbVendorId)}:${hex(i.usbProductId)})` : "Port série";
  }
  if (imp.connexion === "usb") {
    if (!n.usb) throw new Error("Ce navigateur ne gère pas WebUSB : utilise Chrome ou Edge sur ordinateur.");
    const d = await n.usb.requestDevice({ filters: [] });
    return d.productName || `USB ${hex(d.vendorId)}:${hex(d.productId)}`;
  }
  throw new Error("Ce type de branchement ne se règle pas depuis le navigateur.");
}
const hex = (v?: number) => (v ?? 0).toString(16).padStart(4, "0");

export async function appareilAssocie(imp: Imp): Promise<string | null> {
  const n = navigator as Nav;
  try {
    if (imp.connexion === "serie" && n.serial) return (await n.serial.getPorts()).length ? "Port série associé" : null;
    if (imp.connexion === "usb" && n.usb) { const d = (await n.usb.getDevices())[0]; return d ? d.productName || "Imprimante USB associée" : null; }
  } catch { /* rien */ }
  return null;
}

export async function envoyer(imp: Imp, data: Uint8Array) {
  const n = navigator as Nav;
  if (imp.connexion === "serie") {
    if (!n.serial) throw new Error("Port série non disponible dans ce navigateur.");
    const port = (await n.serial.getPorts())[0];
    if (!port) throw new Error("Aucune imprimante associée à cet appareil : Paramètres > Caisses > Périphériques > Associer.");
    if (!port.writable) await port.open({ baudRate: imp.vitesse || 9600 });
    const w = port.writable.getWriter();
    try { await w.write(data); } finally { w.releaseLock(); }
    return;
  }
  if (imp.connexion === "usb") {
    if (!n.usb) throw new Error("WebUSB non disponible dans ce navigateur.");
    const d = (await n.usb.getDevices())[0];
    if (!d) throw new Error("Aucune imprimante associée à cet appareil : Paramètres > Caisses > Périphériques > Associer.");
    if (!d.opened) await d.open();
    if (d.configuration === null) await d.selectConfiguration(1);
    for (const itf of d.configuration.interfaces) {
      for (const alt of itf.alternates) {
        const ep = alt.endpoints.find((e: { direction: string; type: string }) => e.direction === "out" && e.type === "bulk");
        if (!ep) continue;
        if (!itf.claimed) await d.claimInterface(itf.interfaceNumber);
        await d.transferOut(ep.endpointNumber, data);
        return;
      }
    }
    throw new Error("L'imprimante USB n'expose pas de sortie utilisable (le pilote du système la réserve peut-être).");
  }
  throw new Error("Liaison directe impossible pour ce branchement (pont d'impression à venir).");
}

export function testLines(caisse: string, largeur: number): string[] {
  const w = largeur === 58 ? 32 : 48;
  return ["^=**TICKET DE TEST", `^Caisse ${caisse}`, "-".repeat(w), "Accents : é è ê à ç ù ô î €", "Largeur : " + "1234567890".repeat(5).slice(0, w), "-".repeat(w), `^${new Date().toLocaleString("fr-FR")}`];
}
