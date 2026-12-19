// Pourboires V1 : saisie à l'encaissement (restauration), hors ticket, hors TVA, hors empreinte ; état par serveur ; fermeture de journée.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [email, mdp, emailDetail, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
const CAP = "/mnt/project-files/caisse-web/captures/";
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }); const p = await ctx.newPage();
  p.on("dialog", (d) => d.accept());
  const login = async (pg, m) => { await pg.goto(base + "/connexion"); await pg.fill("#email", m); await pg.fill("#password", mdp); await pg.click("button:has-text('Se connecter')"); await pg.waitForTimeout(2500); };
  await login(p, email);
  const tenant = sql(`select tenant_id from users where email='${email}'`);
  const t0 = new Date(Date.now() - 2000).toISOString();
  for (let i = 0; i < 3; i++) { await p.goto(base + "/app/journee/ouverture"); const bt = await p.$("button:has-text('Ouvrir la journée')"); if (!bt) break; await bt.click(); await p.waitForTimeout(1500); }
  await p.goto(base + "/app/caisse"); await p.waitForTimeout(2500);
  const jour = sql(`select id from days where tenant_id='${tenant}' and status='open' limit 1`);
  const esp0 = sql(`select coalesce(sum(amount_cents),0) from pourboires where tenant_id='${tenant}' and day_id='${jour}' and method='especes'`);
  await p.locator('button:has-text("Soda 33 cl")').first().click(); await p.waitForTimeout(400);
  await p.locator("button.tk-go").click(); await p.waitForTimeout(800);
  v("zone Pourboire dans la fenêtre de paiement", await p.locator(".pm-pourboire").count() === 1);
  await p.locator(".pm-pourboire button:has-text('10 %')").click();
  const val = await p.locator(".pm-pourboire input").inputValue();
  v("10 % de 3,50 = 0,35", val === "0,35", val);
  await p.locator(".pm-pourboire input").fill("1,00");
  await p.locator(".pm-pourboire select").selectOption("especes");
  await p.screenshot({ path: CAP + "pourboire-caisse-1366.png" });
  await p.setViewportSize({ width: 1920, height: 1080 }); await p.waitForTimeout(300); await p.screenshot({ path: CAP + "pourboire-caisse-1920.png" }); await p.setViewportSize({ width: 1366, height: 768 });
  await p.locator(".pm-mode[data-mode='cb'] .pm-reste, .pm-mode:nth-child(2) .pm-reste").first().click().catch(() => {});
  await p.locator("button.pm-valider").click(); await p.waitForTimeout(2500);
  const id = sql(`select id from sales where tenant_id='${tenant}' and created_at > '${t0}' order by created_at desc limit 1`);
  v("vente créée", !!id);
  v("pourboire enregistré à part : 1,00 espèces, lié au ticket", sql(`select amount_cents||'|'||method from pourboires where sale_id='${id}'`) === "100|especes");
  v("ticket hors pourboire : total 3,50, règlements 3,50", sql(`select total_cents from sales where id='${id}'`) === "350" && sql(`select sum(amount_cents) from payments where sale_id='${id}'`) === "350", sql(`select total_cents from sales where id='${id}'`));
  // intégrité de la chaîne
  await p.goto(base + "/app/parametres/integrite"); await p.waitForTimeout(2000);
  const it = await p.locator("body").innerText();
  v("contrôle d'intégrité : aucune rupture", !/rupture|altér/i.test(it.replace(/aucune (rupture|altération)/gi, "")), it.slice(0, 0));
  // état par serveur
  const wd = sql(`select work_date from days where id='${jour}'`);
  await p.goto(base + `/app/journee/pourboires?du=${wd}&au=${wd}`); await p.waitForTimeout(1200);
  const t = await p.locator("table.list").innerText();
  v("état par serveur : espèces 1,00 € affiché", /1,00\s€/.test(t) && /Total/.test(t));
  await p.screenshot({ path: CAP + "pourboires-etat-1366.png" });
  // fermeture : espèces attendues tiennent compte du pourboire espèces
  await p.goto(base + "/app/journee/fermeture"); await p.waitForTimeout(1500);
  const f = await p.locator("body").innerText();
  v("fermeture : ligne « Pourboires en espèces » (hors ventes)", /Pourboires en espèces/.test(f));
  await p.screenshot({ path: CAP + "pourboire-fermeture-1366.png" });
  // détail : rubrique absente
  const q = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  await login(q, emailDetail);
  await q.goto(base + "/app/journee/pourboires"); await q.waitForTimeout(1200);
  v("vente au détail : rubrique Pourboires absente", !/\/journee\/pourboires/.test(q.url()) && (await q.locator("a[href='/app/journee/pourboires']").count()) === 0, q.url());
  sql(`delete from pourboires where sale_id='${id}'`);
  console.log(ko ? `${ko} KO` : "TOUT OK"); await b.close(); process.exit(ko ? 1 : 0);
})();
