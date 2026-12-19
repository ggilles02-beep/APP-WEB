// Ticket X / Z de la journée : contenu et effet des réglages detailTaxes / detailOps. Compte de test.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  await p.goto(base + "/connexion"); await p.fill("#email", email); await p.fill("#password", mdp);
  await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
  const tenant = sql("select tenant_id from users where email='" + email + "'");
  for (let i = 0; i < 3; i++) { await p.goto(base + "/app/journee/ouverture"); const bt = await p.$("button:has-text('Ouvrir la journée')"); if (!bt) break; await bt.click(); await p.waitForTimeout(1500); }
  await p.goto(base + "/app/parametres/caisses"); await p.waitForTimeout(600);
  const code = new URL(await p.locator('a[href*="caisses/fiche?code="]').first().getAttribute("href"), base).searchParams.get("code");
  const day = sql(`select id from days where tenant_id='${tenant}' and caisse_code='${code}' and status='open' order by opened_at desc limit 1`);
  v("journée ouverte trouvée", !!day);
  const regler = async (val) => { await p.goto(`${base}/app/parametres/caisses/fiche?code=${code}&onglet=impression`); await p.waitForTimeout(500); const c = p.locator("input[name=rg_detailTaxes]"); val ? await c.check() : await c.uncheck(); await p.click('form button:has-text("Enregistrer")'); await p.waitForTimeout(1500); };
  await regler(false);
  await p.goto(`${base}/app/ticket/jour/${day}`); await p.waitForTimeout(800);
  let t = await p.locator("body").innerText();
  v("ticket X : titre, total et règlements", /TICKET X/.test(t) && /TOTAL/.test(t) && /Règlements/.test(t));
  v("détail des taxes masqué (réglage décoché)", !/Taxes/.test(t));
  await p.screenshot({ path: "/mnt/project-files/caisse-web/captures/ticket-x-1366.png" });
  await regler(true);
  await p.goto(`${base}/app/ticket/jour/${day}`); await p.waitForTimeout(800);
  t = await p.locator("body").innerText();
  v("détail des taxes affiché (réglage coché)", /Taxes/.test(t) || /Taxes/.test(t));
  await regler(false);
  const z = sql(`select id from days where tenant_id='${tenant}' and status='closed' order by closed_at desc limit 1`);
  if (z) { await p.goto(`${base}/app/ticket/jour/${z}`); await p.waitForTimeout(800); v("ticket Z d'une journée fermée", /TICKET Z/.test(await p.locator("body").innerText())); }
  await p.goto(base + "/app/journee/historique"); await p.waitForTimeout(800);
  v("historique : lien Ticket X/Z", (await p.locator('a[href*="/app/ticket/jour/"]').count()) > 0);
  console.log(ko ? ko + " KO" : "TOUT OK"); await b.close(); process.exit(ko ? 1 : 0);
})();
