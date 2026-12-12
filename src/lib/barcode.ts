// Code-barres EAN 13 en SVG (étiquettes articles). Calcul pur, utilisable côté navigateur.
const L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const R = L.map((c) => c.replace(/./g, (b) => (b === "0" ? "1" : "0")));
const G = R.map((c) => c.split("").reverse().join(""));
const PARITE = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];

export function ean13Valide(code: string): boolean {
  if (!/^\d{13}$/.test(code)) return false;
  const d = code.split("").map(Number);
  const s = d.slice(0, 12).reduce((t, x, i) => t + x * (i % 2 ? 3 : 1), 0);
  return (10 - (s % 10)) % 10 === d[12];
}

/** Suite de modules (1 = barre) d'un EAN 13 : 95 modules. */
export function ean13Modules(code: string): string {
  const d = code.split("").map(Number);
  const p = PARITE[d[0]];
  let s = "101";
  for (let i = 1; i <= 6; i++) s += (p[i - 1] === "L" ? L : G)[d[i]];
  s += "01010";
  for (let i = 7; i <= 12; i++) s += R[d[i]];
  return s + "101";
}

/** SVG d'un EAN 13 (barres de garde plus longues, chiffres sous les barres). */
export function ean13Svg(code: string, hauteur = 40): string {
  const m = ean13Modules(code);
  const x0 = 9; // marge de gauche pour le premier chiffre
  const garde = new Set([0, 1, 2, 45, 46, 47, 48, 49, 92, 93, 94]);
  let bars = "";
  for (let i = 0; i < m.length; i++) {
    if (m[i] !== "1") continue;
    bars += `<rect x="${x0 + i}" y="0" width="1" height="${garde.has(i) ? hauteur + 5 : hauteur}"/>`;
  }
  const t = (x: number, s: string) => `<text x="${x}" y="${hauteur + 9}" font-size="9" text-anchor="middle" font-family="monospace">${s}</text>`;
  const txt = t(4, code[0]) + t(x0 + 3 + 21, code.slice(1, 7)) + t(x0 + 50 + 21, code.slice(7));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${x0 + 95 + 4} ${hauteur + 11}" preserveAspectRatio="xMidYMid meet">${bars}${txt}</svg>`;
}

/** Code-barres EAN 13 du numéro de ticket (préfixe 29 = usage interne + 10 chiffres + clé) : imprimé sur tous les modèles de ticket. */
export function codeTicket(numero: number): string {
  const base = "29" + String(Math.max(0, Math.floor(numero))).padStart(10, "0").slice(-10);
  let somme = 0;
  for (let i = 0; i < 12; i++) somme += Number(base[i]) * (i % 2 ? 3 : 1);
  return base + String((10 - (somme % 10)) % 10);
}
/** Numéro de ticket lu dans un code scanné (13 chiffres commençant par 29) ou tapé à la main. */
export function numeroDeCode(saisie: string): number | null {
  const t = saisie.trim().replace(/\s/g, "");
  if (/^29\d{11}$/.test(t)) return Number(t.slice(2, 12));
  return /^\d{1,10}$/.test(t) ? Number(t) : null;
}
