// Code article et code-barres article imprimables sur le ticket et la facture A4 (fiche caisse > Ticket de caisse > Options de présentation).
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
  const maj = (j) => sql(`update tenants set settings = jsonb_set(settings,'{caisses,0,prefs,reglages}', coalesce(settings#>'{caisses,0,prefs,reglages}','{}'::jsonb) || '${j}'::jsonb) where id='${tenant}'`);
  let pid = "", ancien = "";
  try {
    for (let i = 0; i < 3; i++) { await p.goto(base + "/app/journee/ouverture"); const bt = await p.$("button:has-text('Ouvrir la journée')"); if (!bt) break; await bt.click(); await p.waitForTimeout(1500); }
    await p.goto(base + "/app/caisse"); await p.waitForTimeout(2000);
    await p.locator('button:has-text("Article auto")').first().click(); await p.waitForTimeout(300);
    await p.locator(".tk-pay button").first().click(); await p.waitForTimeout(3500);
    const sid = sql(`select id from sales where tenant_id='${tenant}' order by created_at desc limit 1`);
    pid = sql(`select product_id from sale_lines where sale_id='${sid}' limit 1`);
    const sku = sql(`select sku from products where id='${pid}'`);
    ancien = sql(`select profile::text from products where id='${pid}'`);
    sql(`update products set profile = profile || '{"codeBarre":"3760123456784"}'::jsonb where id='${pid}'`);
    const lire = async () => { await p.goto(base + `/app/ticket/${sid}?apercu=1`); await p.waitForTimeout(1200); return p.locator("body").innerText(); };
    maj('{"optCodeArticle":true,"optCodeBarresArticle":false}');
    let t = await lire();
    v("code article seul", t.includes(sku + " Article auto") && !t.includes("3760123456784"));
    maj('{"optCodeArticle":false,"optCodeBarresArticle":true}');
    t = await lire();
    v("code-barres seul", !t.includes(sku) && t.includes("3760123456784 Article auto"));
    maj('{"optCodeArticle":true,"optCodeBarresArticle":true}');
    t = await lire();
    v("les deux", t.includes(sku + " 3760123456784 Article auto"));
    await p.screenshot({ path: "/mnt/project-files/caisse-web/captures/ticket-codes-1366.png" });
    await p.setViewportSize({ width: 1920, height: 1080 }); await lire();
    await p.screenshot({ path: "/mnt/project-files/caisse-web/captures/ticket-codes-1920.png" });
    const trop = await p.evaluate(() => [...document.querySelectorAll(".ticket td, .ticket small")].filter((e) => e.scrollWidth > e.clientWidth + 1).length);
    v("texte non coupé", trop === 0);
    sql(`update tenants set settings = settings where id='${tenant}'`);
    // Facture A4 : client avec adresse requis
    const cid = sql(`insert into tiers (tenant_id,name,profile) values ('${tenant}','Client codes','{"address1":"1 rue Test","zip":"75001","city":"Paris"}') returning id`).split("\n")[0];
    sql(`set caisse.restauration='on'; update sales set customer_id='${cid}' where id='${sid}'`);
    await p.goto(base + `/app/ticket/${sid}/facture?apercu=1`); await p.waitForTimeout(1500);
    const f = await p.locator("body").innerText();
    v("facture A4 : code-barres dans la désignation", f.includes("3760123456784"));
    sql(`set caisse.restauration='on'; update sales set customer_id=null where id='${sid}'`); sql(`delete from tiers where id='${cid}'`);
  } finally {
    if (pid) sql(`update products set profile='${ancien.replace(/'/g, "''")}'::jsonb where id='${pid}'`);
    sql(`update tenants set settings = jsonb_set(settings,'{caisses,0,prefs,reglages}','${sauve.replace(/'/g, "''")}'::jsonb) where id='${tenant}'`);
  }
  console.log(ko ? `${ko} KO` : "TOUT OK"); await b.close(); process.exit(0);
})();
