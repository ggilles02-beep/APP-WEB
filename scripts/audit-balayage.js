// Balayage : visite toutes les pages /app accessibles depuis les menus, à 1366 et 1920. Signale : erreur HTTP/JS, débordement horizontal de la page, textes coupés.
const { chromium } = require("playwright");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }); const p = await ctx.newPage();
  const erreurs = []; p.on("pageerror", (e) => erreurs.push(String(e).slice(0, 120)));
  await p.goto(base + "/connexion"); await p.fill("#email", email); await p.fill("#password", mdp);
  await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
  const vus = new Set(["/app"]); const file = ["/app"]; const dangereux = /deconnexion|logout|supprimer|quitter|reset|fermer|caisse\/retour|imprimer|export|\.csv|\.xlsx|telecharg|sauvegardes\/(telecharger|restaurer)/i;
  while (file.length && vus.size < 220) {
    const u = file.shift();
    try { await p.goto(base + u, { waitUntil: "domcontentloaded", timeout: 20000 }); await p.waitForTimeout(600); } catch { continue; }
    const hs = await p.$$eval("a[href^='/app']", (as) => as.map((a) => a.getAttribute("href")));
    for (const h of hs) { const c = h.split("#")[0]; if (!vus.has(c) && !dangereux.test(c) && !/[0-9a-f]{8}-[0-9a-f]{4}/.test(c) && c.split("?").length < 3) { vus.add(c); file.push(c); } }
  }
  const rapport = [];
  for (const [w, h] of [[1366, 768], [1920, 1080]]) {
    await p.setViewportSize({ width: w, height: h });
    for (const u of vus) {
      erreurs.length = 0;
      let st = 0;
      try { const r = await p.goto(base + u, { waitUntil: "domcontentloaded", timeout: 20000 }); st = r ? r.status() : 0; await p.waitForTimeout(500); } catch { rapport.push([w, u, "TIMEOUT"]); continue; }
      const m = await p.evaluate(() => {
        const de = document.documentElement; const main = document.querySelector("main") || document.body;
        const coupes = [...main.querySelectorAll("label,th,button,h1,h2,h3,legend,span,a,td")].filter((e) => e.children.length === 0 && e.textContent.trim().length > 3 && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow !== "visible" && getComputedStyle(e).textOverflow === "ellipsis").length;
        return { sx: de.scrollWidth - innerWidth, sy: de.scrollHeight - innerHeight, coupes, txt: document.body.innerText.slice(0, 200) };
      });
      const pbs = [];
      if (st >= 400) pbs.push("HTTP " + st);
      if (/Application error|Internal Server Error|This page couldn.t load/i.test(m.txt)) pbs.push("ERREUR AFFICHÉE");
      if (erreurs.length) pbs.push("JS: " + erreurs[0]);
      if (m.sx > 4) pbs.push("débordement horizontal +" + m.sx);
      if (m.coupes > 0) pbs.push(m.coupes + " texte(s) coupé(s)");
      if (m.sy > 40 && u.includes("caisse")) pbs.push("défilement vertical +" + m.sy);
      if (pbs.length) rapport.push([w, u, pbs.join(" ; ")]);
    }
  }
  console.log(vus.size + " pages visitées ; " + rapport.length + " signalements");
  for (const r of rapport) console.log(r.join(" | "));
  await b.close(); process.exit(0);
})();
