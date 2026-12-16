// Modèles de ticket fournis (Élégant, Boutique, Épuré, Gala, Avec code-barres) : rendu sans coupure en 80 mm et 58 mm, captures, éditeur.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
const CAP = "/mnt/project-files/caisse-web/captures/";
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }); const p = await ctx.newPage();
  await p.goto(base + "/connexion"); await p.fill("#email", email); await p.fill("#password", mdp);
  await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
  await ctx.addInitScript(() => { window.print = () => {}; });
  const tenant = sql("select tenant_id from users where email='" + email + "'");
  let pid = "", ancien = "";
  try {
    for (let i = 0; i < 3; i++) { await p.goto(base + "/app/journee/ouverture"); const bt = await p.$("button:has-text('Ouvrir la journée')"); if (!bt) break; await bt.click(); await p.waitForTimeout(1500); }
    await p.goto(base + "/app/caisse"); await p.waitForTimeout(2000);
    await p.locator('button:has-text("Article auto")').first().click(); await p.waitForTimeout(300);
    await p.locator('button:has-text("Article auto")').first().click(); await p.waitForTimeout(300);
    await p.locator(".tk-pay button").first().click(); await p.waitForTimeout(3500);
    const sid = sql(`select id from sales where tenant_id='${tenant}' order by created_at desc limit 1`);
    pid = sql(`select product_id from sale_lines where sale_id='${sid}' limit 1`);
    ancien = sql(`select profile::text from products where id='${pid}'`);
    sql(`update products set profile = profile || '{"codeBarre":"3760123456784"}'::jsonb where id='${pid}'`);
    for (const id of ["elegant", "boutique", "epure", "gala", "codebarres"]) {
      for (const larg of [80, 58]) {
        await p.setViewportSize({ width: 1366, height: 768 });
        await p.goto(base + `/app/ticket/${sid}?apercu=1&mise=${id}`); await p.waitForTimeout(800);
        if (larg === 58) await p.evaluate(() => document.querySelector(".ticket").classList.add("t58"));
        const r = await p.evaluate(() => { const t = document.querySelector(".ticket"); const tb = t.getBoundingClientRect(); const mauvais = [...t.querySelectorAll("*")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > tb.right + 1 || r.left < tb.left - 1); }).length; const coupe = [...t.querySelectorAll("td,div,b,span")].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== "visible").length; return { mm: Math.round(tb.width / 96 * 254) / 10, mauvais, coupe }; });
        v(`${id} ${larg} mm : largeur papier et rien qui déborde`, Math.abs(r.mm - larg) < 1 && r.mauvais === 0 && r.coupe === 0, JSON.stringify(r));
        if (larg === 80) await p.locator(".ticket").screenshot({ path: CAP + `ticket-modele-${id}.png` });
      }
    }
    // Capture groupée 1366 et 1920 : les 5 modèles côte à côte
    for (const [w, h] of [[1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.setContent(`<body style="margin:0;background:#f5f6fa;display:flex;gap:10px;justify-content:center;padding:10px">${["elegant", "boutique", "epure", "gala", "codebarres"].map((i) => `<img src="data:image/png;base64,${require("fs").readFileSync(CAP + `ticket-modele-${i}.png`).toString("base64")}" style="width:calc(20% - 10px);align-self:flex-start">`).join("")}</body>`);
      await p.screenshot({ path: CAP + `tickets-modeles-${w}.png` });
    }
    // Aperçu : tous les modèles dans une seule liste de choix (proposés + entreprise + facture A4)
    await p.setViewportSize({ width: 1366, height: 768 });
    await p.goto(base + `/app/ventes/${sid}`); await p.waitForTimeout(1200);
    await p.click("button:has-text('Aperçu')"); await p.waitForTimeout(1500);
    const opts = await p.locator("select[aria-label=\"Modèle d'édition\"] option").allInnerTexts();
    v("aperçu : une liste avec tous les modèles et la facture A4", ["Modèle de la caisse", "Élégant", "Boutique (enseigne en noir)", "Épuré", "Gala (étoiles)", "Avec code-barres (dessin)", "Classique (actuel)", "Facture A4"].every((x) => opts.some((o) => o.includes(x))), opts.join("|"));
    await p.click("button[aria-label=Fermer]").catch(() => {});
    sql(`update tenants set settings = jsonb_set(settings,'{caisses,0,prefs,reglages}', coalesce(settings#>'{caisses,0,prefs,reglages}','{}'::jsonb) || '{"ticketAutorises":"elegant, Gala (étoiles)"}'::jsonb) where id='${tenant}'`);
    await p.goto(base + `/app/ventes/${sid}`); await p.waitForTimeout(1200); await p.click("button:has-text('Aperçu')"); await p.waitForTimeout(1500);
    const restreint = await p.locator("select[aria-label=\"Modèle d'édition\"] option").allInnerTexts();
    v("modèles autorisés : liste restreinte", restreint.some((o) => o.includes("Élégant")) && restreint.some((o) => o.includes("Gala")) && !restreint.some((o) => o.includes("Épuré")), restreint.join("|"));
    sql(`update tenants set settings = jsonb_set(settings,'{caisses,0,prefs,reglages}', coalesce(settings#>'{caisses,0,prefs,reglages}','{}'::jsonb) || '{"ticketAutorises":""}'::jsonb) where id='${tenant}'`);
    await p.goto(base + `/app/ventes/${sid}`); await p.waitForTimeout(1200); await p.click("button:has-text('Aperçu')"); await p.waitForTimeout(1500);
    await p.selectOption("select[aria-label=\"Modèle d'édition\"]", "m:elegant"); await p.waitForTimeout(1200);
    v("aperçu : le modèle choisi s'affiche", (await p.locator("iframe.apercu-frame").getAttribute("src")).includes("mise=elegant"));
    const avant = Number(sql(`select count(*) from events where tenant_id='${tenant}' and type='ticket' and message like '%impression n°%'`));
    await p.click(".apercu-foot button:has-text('Imprimer')"); await p.waitForTimeout(2000);
    v("impression depuis l'aperçu journalisée", Number(sql(`select count(*) from events where tenant_id='${tenant}' and type='ticket' and message like '%impression n°%'`)) === avant + 1);
    await p.screenshot({ path: CAP + "ticket-apercu-liste-1366.png" });
    await p.setViewportSize({ width: 1920, height: 1080 }); await p.waitForTimeout(500);
    await p.screenshot({ path: CAP + "ticket-apercu-liste-1920.png" });
    // Éditeur des modèles (Paramètres > Documents) : rien de coupé
    for (const [w, h] of [[1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.goto(base + "/app/parametres/ticket?mise=elegant"); await p.waitForTimeout(1200);
      const dep = await p.evaluate(() => [...document.querySelectorAll(".tk-reglages label, .tk-reglages select, .tk-reglages input")].filter((e) => e.getBoundingClientRect().right > innerWidth).length);
      v(`éditeur ${w} : rien hors écran`, dep === 0, String(dep));
      await p.screenshot({ path: CAP + `ticket-editeur-${w}.png` });
    }
  } finally {
    sql(`delete from events where tenant_id='${tenant}' and type='ticket' and message like '%impression n°%' and created_at > now() - interval '10 minutes'`);
    if (pid) sql(`update products set profile='${ancien.replace(/'/g, "''")}'::jsonb where id='${pid}'`);
  }
  console.log(ko ? `${ko} KO` : "TOUT OK"); await b.close(); process.exit(0);
})();
