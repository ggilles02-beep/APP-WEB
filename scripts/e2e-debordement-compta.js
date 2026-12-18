// Vérifie qu'aucun tableau ni champ ne déborde de sa carte (1366 et 1920) sur les écrans comptables.
const { chromium } = require("playwright");
const base = process.env.BASE || "http://localhost:3000";
const [mail, mdp] = process.argv.slice(2);
const PAGES = ["/app/parametres/societe/familles-comptables", "/app/parametres/societe/comptes", "/app/parametres/societe/clients", "/app/clients/fiche", "/app/data/fournisseurs/fiche"];
(async () => {
  const b = await chromium.launch(); let ko = 0;
  for (const w of [1366, 1920]) {
    const p = await b.newPage({ viewport: { width: w, height: w === 1366 ? 768 : 1080 } });
    await p.goto(base + "/connexion"); await p.fill("#email", mail); await p.fill("#password", mdp); await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
    for (const u of PAGES) {
      await p.goto(base + u); await p.waitForTimeout(1200);
      const r = await p.evaluate(() => {
        const out = [];
        if (document.documentElement.scrollWidth > innerWidth + 1) out.push("page déborde");
        for (const card of document.querySelectorAll("main .card, main .table-wrap")) {
          const cr = card.getBoundingClientRect();
          if (card.scrollWidth > card.clientWidth + 1) out.push("carte défile (" + card.scrollWidth + ">" + card.clientWidth + ")");
          for (const e of card.querySelectorAll("input,select,th,td,label,button")) {
            const r = e.getBoundingClientRect();
            if (r.width && r.right > cr.right + 1) { out.push("dépasse : " + (e.name || e.textContent.trim().slice(0, 20))); break; }
          }
        }
        return out;
      });
      console.log(r.length ? "KO" : "ok", w, u, r.join(" | ")); if (r.length) ko++;
    }
    await p.close();
  }
  await b.close(); process.exit(ko ? 1 : 0);
})();
