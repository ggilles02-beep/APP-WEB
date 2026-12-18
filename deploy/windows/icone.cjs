// Fabrique caisse.ico (16 à 256 px) à partir de icone.svg, avec le Chromium de Playwright.
//   node deploy/windows/icone.cjs        (appelé par construire.sh quand Playwright est installé)
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const ICI = __dirname;
const TAILLES = [256, 128, 64, 48, 32, 24, 16];

(async () => {
  const svg = fs.readFileSync(path.join(ICI, "icone.svg"), "utf8").replace(/<!--[\s\S]*?-->/g, "");
  const b = await chromium.launch();
  const p = await b.newPage();
  const pngs = [];
  for (const s of TAILLES) {
    await p.setViewportSize({ width: s, height: s });
    await p.setContent(`<html><body style="margin:0;background:transparent">${svg.replace("<svg ", `<svg width="${s}" height="${s}" `)}</body></html>`);
    pngs.push(await p.screenshot({ omitBackground: true }));
  }
  await b.close();
  // Format ICO : en-tête, répertoire (16 octets par image), puis les images PNG.
  const tete = Buffer.alloc(6);
  tete.writeUInt16LE(0, 0); tete.writeUInt16LE(1, 2); tete.writeUInt16LE(pngs.length, 4);
  let pos = 6 + 16 * pngs.length;
  const rep = pngs.map((png, i) => {
    const e = Buffer.alloc(16), s = TAILLES[i];
    e.writeUInt8(s >= 256 ? 0 : s, 0); e.writeUInt8(s >= 256 ? 0 : s, 1);
    e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6);
    e.writeUInt32LE(png.length, 8); e.writeUInt32LE(pos, 12);
    pos += png.length;
    return e;
  });
  fs.writeFileSync(path.join(ICI, "caisse.ico"), Buffer.concat([tete, ...rep, ...pngs]));
  console.log("caisse.ico créé (" + TAILLES.join(", ") + " px)");
})();
