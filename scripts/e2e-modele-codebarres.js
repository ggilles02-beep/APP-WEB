// Modèle de ticket « Avec code-barres (dessin) » : dessin EAN 13 sous chaque article, lisible, sans coupure ; modèle actuel inchangé.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }); const p = await ctx.newPage();
  await p.goto(base + "/connexion"); await p.fill("#email", email); await p.fill("#password", mdp);
  await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
  const tenant = sql("select tenant_id from users where email='" + email + "'");
  const sauve = sql(`select coalesce(settings#>'{caisses,0,prefs,reglages}','{}') from tenants where id='${tenant}'`);
  let pid = "", ancien = "";
  try {
    for (let i = 0; i < 3; i++) { await p.goto(base + "/app/journee/ouverture"); const bt = await p.$("button:has-text('Ouvrir la journée')"); if (!bt) break; await bt.click(); await p.waitForTimeout(1500); }
    await p.goto(base + "/app/caisse"); await p.waitForTimeout(2000);
    await p.locator('button:has-text("Article auto")').first().click(); await p.waitForTimeout(300);
    await p.locator(".tk-pay button").first().click(); await p.waitForTimeout(3500);
    const sid = sql(`select id from sales where tenant_id='${tenant}' order by created_at desc limit 1`);
    pid = sql(`select product_id from sale_lines where sale_id='${sid}' limit 1`);
    ancien = sql(`select profile::text from products where id='${pid}'`);
    sql(`update products set profile = profile || '{"codeBarre":"3760123456784"}'::jsonb where id='${pid}'`);
    await p.goto(base + `/app/ticket/${sid}?apercu=1`); await p.waitForTimeout(1000);
    v("modèle actuel : pas de dessin", (await p.locator(".ticket-codebarres-ligne").count()) === 0);
    await p.goto(base + `/app/ticket/${sid}?apercu=1&mise=codebarres`); await p.waitForTimeout(1000);
    v("modèle code-barres : dessin sous l'article", (await p.locator(".ticket-codebarres-ligne svg").count()) === 1);
    const r = await p.evaluate(() => { const s = document.querySelector(".ticket-codebarres-ligne svg"); const t = document.querySelector("table"); const a = s.getBoundingClientRect(), c = t.getBoundingClientRect(); return { w: a.width, h: a.height, dedans: a.left >= c.left - 1 && a.right <= c.right + 1 }; });
    v("dessin lisible (≥ 180 px de large) et dans le ticket", r.w >= 180 && r.dedans, JSON.stringify(r));
    const col = await p.evaluate(() => { const t = document.querySelector(".ticket"); const cs = getComputedStyle(t); const w = t.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); const sp = document.createElement("span"); sp.style.cssText = "position:absolute;visibility:hidden;white-space:pre;font:inherit"; sp.textContent = "0".repeat(100); t.appendChild(sp); const cw = sp.getBoundingClientRect().width / 100; sp.remove(); return { colonnes: Math.floor(w / cw), mm: Math.round(t.getBoundingClientRect().width / 96 * 254) / 10 }; });
    v("papier 80 mm : 48 colonnes", col.colonnes >= 47 && col.colonnes <= 49 && Math.abs(col.mm - 80) < 1, JSON.stringify(col));
    await p.goto(base + `/app/ticket/${sid}?apercu=1&mise=boutique`); await p.waitForTimeout(1000);
    const wm = await p.evaluate(() => document.querySelector(".ticket-codebarres-ligne svg").getBoundingClientRect().width);
    v("taille « moyen » (38 mm) plus petite que « grand » (50 mm)", Math.abs(wm - 143.6) < 4 && wm < r.w, String(wm));
    await p.goto(base + `/app/ticket/${sid}?apercu=1&mise=codebarres`); await p.waitForTimeout(1000);
    await p.screenshot({ path: "/mnt/project-files/caisse-web/captures/ticket-modele-codebarres-1366.png" });
    await p.setViewportSize({ width: 1920, height: 1080 }); await p.goto(base + `/app/ticket/${sid}?apercu=1&mise=codebarres`); await p.waitForTimeout(1000);
    await p.screenshot({ path: "/mnt/project-files/caisse-web/captures/ticket-modele-codebarres-1920.png" });
    sql(`update products set profile = profile || '{"codeBarre":"1234"}'::jsonb where id='${pid}'`);
    await p.goto(base + `/app/ticket/${sid}?apercu=1&mise=codebarres`); await p.waitForTimeout(1000);
    v("code non EAN 13 : pas de dessin", (await p.locator(".ticket-codebarres-ligne").count()) === 0);
  } finally {
    if (pid) sql(`update products set profile='${ancien.replace(/'/g, "''")}'::jsonb where id='${pid}'`);
    sql(`update tenants set settings = jsonb_set(settings,'{caisses,0,prefs,reglages}','${sauve.replace(/'/g, "''")}'::jsonb) where id='${tenant}'`);
  }
  console.log(ko ? `${ko} KO` : "TOUT OK"); await b.close(); process.exit(0);
})();
