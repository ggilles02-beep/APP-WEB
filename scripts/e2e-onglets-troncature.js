// Textes coupés et défilement de page sur les onglets de la fiche caisse (1366 et 1920).
const { chromium } = require("playwright");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch(); let ko = 0;
  for (const [w, h] of [[1366, 768], [1920, 1080]]) {
    const p = await b.newPage({ viewport: { width: w, height: h } });
    await p.goto(base + "/connexion"); await p.fill("#email", email); await p.fill("#password", mdp);
    await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
    await p.goto(base + "/app/parametres/caisses"); await p.waitForTimeout(600);
    const href = await p.locator('a[href*="/caisses/fiche"]').first().getAttribute("href");
    for (const tab of ["preferences", "gestion", "remise", "journee", "ticket", "impression", "miseenforme"]) {
      await p.goto(base + href.replace(/tab=[a-z]+/, "") + (href.includes("?") ? "&" : "?") + "tab=" + tab); await p.waitForTimeout(700);
      const r = await p.evaluate(() => {
        const out = [];
        document.querySelectorAll(".shell main button, .shell main label, .shell main select, .shell main input, .shell main h2, .shell main h3, .shell main legend, .shell main .tab, .shell main th, .shell main span").forEach((e) => {
          const cs = getComputedStyle(e); if (cs.display === "none" || !e.offsetWidth) return;
          if (e.tagName === "SELECT") { const o = e.options[e.selectedIndex]; const c = document.createElement("span"); c.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:${cs.font}`; c.textContent = o ? o.text : ""; document.body.appendChild(c); const wd = c.offsetWidth; c.remove(); if (wd > e.clientWidth - 22) out.push("select: " + (o?.text || "").slice(0, 40)); return; }
          if (e.tagName === "INPUT") return;
          if (e.scrollWidth > e.clientWidth + 1 && cs.overflow !== "visible") out.push(e.tagName + ": " + (e.textContent || "").trim().slice(0, 40));
        });
        return { out: out.slice(0, 8), scroll: document.documentElement.scrollHeight - innerHeight };
      });
      const mal = r.out.length || (w === 1366 && r.scroll > 4);
      if (mal) ko++;
      console.log(mal ? "KO" : "ok", w, tab, `défilement +${r.scroll}px`, r.out.join(" | "));
    }
    await p.close();
  }
  console.log(ko ? ko + " écran(s) à corriger" : "aucun texte coupé, aucun défilement"); await b.close(); process.exit(ko ? 1 : 0);
})();
