// Marquage DUPLICATA des réimpressions du ticket : original puis DUPLICATA n° k, journalisés (events type ticket). Chaîne NF525 inchangée.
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
  for (let i = 0; i < 3; i++) { await p.goto(base + "/app/journee/ouverture"); const bt = await p.$("button:has-text('Ouvrir la journée')"); if (!bt) break; await bt.click(); await p.waitForTimeout(1500); }
  await p.goto(base + "/app/caisse"); await p.waitForTimeout(2000);
  await p.locator('button:has-text("Article auto")').first().click(); await p.waitForTimeout(300);
  await p.locator(".tk-pay button").first().click(); await p.waitForTimeout(3500);
  const sid = sql(`select id from sales where tenant_id='${tenant}' order by created_at desc limit 1`);
  const hash0 = sql(`select hash||prev_hash from sales where id='${sid}'`);
  const nb = () => Number(sql(`select count(*) from events where tenant_id='${tenant}' and type='ticket' and message like (select 'Ticket %' ) and message like '%impression n°%' and created_at > now() - interval '10 minutes'`));
  const n0 = nb();
  await p.addInitScript(() => { window.print = () => {}; });
  const imprimer = async () => { await p.goto(base + `/app/ticket/${sid}`); await p.waitForTimeout(1000); const t = await p.locator("body").innerText(); await p.click("button:has-text('Imprimer')"); await p.waitForTimeout(1200); return t; };
  let t = await imprimer();
  v("1re impression : original, sans DUPLICATA", !/DUPLICATA/.test(t));
  t = await imprimer();
  v("2e impression : DUPLICATA n° 2", /DUPLICATA n° 2 · \d{2}\/\d{2}\/\d{4}/.test(t));
  t = await imprimer();
  v("3e impression : DUPLICATA n° 3", /DUPLICATA n° 3/.test(t));
  v("3 impressions journalisées", nb() - n0 === 3, String(nb() - n0));
  v("consultation (aperçu) : marque visible", /DUPLICATA n° 4/.test(await (async () => { await p.goto(base + `/app/ticket/${sid}?apercu=1`); await p.waitForTimeout(800); return p.locator("body").innerText(); })()));
  await p.screenshot({ path: "/mnt/project-files/caisse-web/captures/ticket-duplicata-1366.png" });
  await p.setViewportSize({ width: 1920, height: 1080 }); await p.goto(base + `/app/ticket/${sid}?apercu=1`); await p.waitForTimeout(800);
  await p.screenshot({ path: "/mnt/project-files/caisse-web/captures/ticket-duplicata-1920.png" });
  v("ticket et chaîne inchangés", sql(`select hash||prev_hash from sales where id='${sid}'`) === hash0);
  sql(`delete from events where tenant_id='${tenant}' and type='ticket' and message like '%impression n°%' and created_at > now() - interval '10 minutes'`);
  console.log(ko ? `${ko} KO` : "TOUT OK"); await b.close(); process.exit(0);
})();
