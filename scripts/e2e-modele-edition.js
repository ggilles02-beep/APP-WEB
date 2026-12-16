// Choix du modèle d'édition : ticket ou facture A4 dans l'aperçu ; note ou devis A4 en caisse. Compte de test.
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
  // 1. Consultation d'un ticket : aperçu, choix du modèle facture
  const s = sql(`select id from sales s where tenant_id='${tenant}' and cancels_sale_id is null and customer_id is null and not exists (select 1 from sales c where c.cancels_sale_id=s.id) order by created_at desc limit 1`);
  sql(`delete from events where tenant_id='${tenant}' and type='facture' and message like 'Facture A4 · ticket %'`);
  await p.goto(`${base}/app/ventes/${s}`); await p.waitForTimeout(800);
  await p.click("button:has-text('Aperçu')"); await p.waitForTimeout(1500);
  v("aperçu : liste de choix du modèle (ticket par défaut)", (await p.locator('select[aria-label="Modèle d\'édition"]').inputValue()) === "ticket");
  await p.screenshot({ path: "/mnt/project-files/caisse-web/captures/apercu-ticket-modele-1366.png" });
  await p.selectOption('select[aria-label="Modèle d\'édition"]', "facture"); await p.waitForTimeout(2500);
  const fr = p.frameLocator("iframe.apercu-frame");
  v("facture sans client : coordonnées demandées dans l'aperçu", (await fr.locator("#f-nom").count()) === 1);
  await fr.locator("#f-nom").fill("Société Test Aperçu"); await fr.locator("#f-a1").fill("3 rue du Test"); await fr.locator("#f-zip").fill("97100"); await fr.locator("#f-city").fill("Basse-Terre");
  await fr.locator("button:has-text('Voir la facture A4')").click(); await p.waitForTimeout(2500);
  const txt = await fr.locator("body").innerText();
  console.log("h1:", await fr.locator("h1").evaluateAll((h) => h.map((x) => x.textContent + "|" + getComputedStyle(x).display + "|" + getComputedStyle(x).visibility + "|" + x.getBoundingClientRect().x)));
  v("modèle facture A4 dans l'aperçu", /facture/i.test(txt) && /TOTAL TTC/i.test(txt), txt.replace(/\n/g, " ").slice(0, 160));
  await p.screenshot({ path: "/mnt/project-files/caisse-web/captures/apercu-facture-modele-1366.png" });
  await p.setViewportSize({ width: 1920, height: 1080 }); await p.waitForTimeout(600);
  await p.screenshot({ path: "/mnt/project-files/caisse-web/captures/apercu-facture-modele-1920.png" });
  await p.setViewportSize({ width: 1366, height: 768 });
  // 2. Devis A4 en caisse
  const ventes = sql(`select count(*) from sales where tenant_id='${tenant}'`);
  const devis = +sql(`select count(*) from pieces_vente where tenant_id='${tenant}' and nature='devis'`);
  const stock = sql(`select coalesce(sum(stock),0) from products where tenant_id='${tenant}'`);
  // Le bouton « Devis / note » est masqué par défaut en commerce de détail : on l'affiche le temps du test.
  const cli = sql(`select id from tiers where tenant_id='${tenant}' and type='client' and name not like 'Client de passage%' order by created_at limit 1`);
  sql(`update tenants set settings = jsonb_set(settings, '{caisses,0,sale,defaultCustomerId}', to_jsonb('${cli}'::text)) where id='${tenant}'`);
  const avant = sql(`select (settings->'posLayout') is not null from tenants where id='${tenant}'`) === "t";
  if (!avant) { const lay = require("fs").readFileSync(__dirname + "/layout-note-test.json", "utf8").trim().replace(/'/g, "''"); sql(`update tenants set settings = jsonb_set(settings, '{posLayout}', '${lay}'::jsonb) where id='${tenant}'`); }
  for (let i = 0; i < 3; i++) { await p.goto(base + "/app/journee/ouverture"); const bt = await p.$("button:has-text('Ouvrir la journée')"); if (!bt) break; await bt.click(); await p.waitForTimeout(1500); }
  await p.goto(base + "/app/caisse"); await p.waitForTimeout(2000);
  await p.locator('button:has-text("Article auto")').first().click(); await p.waitForTimeout(500);
  await p.click("button.note-btn"); await p.waitForTimeout(500);
  v("devis/note : liste de choix du modèle", (await p.locator('select[aria-label="Modèle d\'édition"]').count()) === 1);
  await p.screenshot({ path: "/mnt/project-files/caisse-web/captures/devis-note-1366.png" });
  await p.selectOption('select[aria-label="Modèle d\'édition"]', "devis");
  const [pop] = await Promise.all([ctx.waitForEvent("page", { timeout: 8000 }), p.click("button:has-text('Établir le devis A4')")]);
  await pop.waitForURL(/caisse\/devis\//, { timeout: 10000 }).catch(() => {}); await pop.waitForTimeout(1500);
  const dt = await pop.locator("body").innerText();
  v("devis A4 affiché (titre Devis, total TTC)", /devis/i.test(dt) && /TOTAL TTC/i.test(dt));
  await pop.screenshot({ path: "/mnt/project-files/caisse-web/captures/devis-a4-1366.png" });
  await pop.pdf({ path: "/mnt/project-files/caisse-web/captures/devis-a4.pdf", format: "A4", printBackground: true });
  await pop.setViewportSize({ width: 1920, height: 1080 }); await pop.waitForTimeout(500);
  await pop.screenshot({ path: "/mnt/project-files/caisse-web/captures/devis-a4-1920.png" });
  v("un devis créé", +sql(`select count(*) from pieces_vente where tenant_id='${tenant}' and nature='devis'`) === devis + 1);
  v("aucune vente créée", sql(`select count(*) from sales where tenant_id='${tenant}'`) === ventes);
  v("stock inchangé", sql(`select coalesce(sum(stock),0) from products where tenant_id='${tenant}'`) === stock);
    sql(`update tenants set settings = jsonb_set(settings, '{caisses,0,sale,defaultCustomerId}', '""') where id='${tenant}'`);
  if (!avant) sql(`update tenants set settings = settings - 'posLayout' where id='${tenant}'`);
  sql(`delete from tiers where tenant_id='${tenant}' and name='Société Test Aperçu'`);
  sql(`delete from events where tenant_id='${tenant}' and type='facture' and message like '%Société Test Aperçu%'`);
  console.log(ko ? ko + " KO" : "tout est bon"); await b.close(); process.exit(ko ? 1 : 0);
})();
