// Édition à la caisse : modèle proposé après encaissement, exemplaires de la facture, e-mail si client, facture d'un devis en A4 + duplicata. Compte de test.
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
  const tenant = sql("select tenant_id from users where email='" + email + "'");
  const sauve = sql(`select settings#>'{caisses,0,prefs}' from tenants where id='${tenant}'`);
  sql(`delete from tiers where tenant_id='${tenant}' and name='Client Test Édition'`);
  const cli = sql(`insert into tiers (tenant_id, type, name, code, email, profile) values ('${tenant}','client','Client Test Édition','CTE','client.edition@example.test','{"address1":"3 rue du Test","zip":"97100","city":"Basse-Terre"}') returning id`).split("\n")[0];
  sql(`update tenants set settings = jsonb_set(jsonb_set(jsonb_set(settings,'{caisses,0,prefs,reglages}', coalesce(settings#>'{caisses,0,prefs,reglages}','{}'::jsonb) || '{"editionDefaut":"facture","factExemplaires":3}'::jsonb), '{caisses,0,prefs,apercu}', '"auto"'), '{caisses,0,sale,defaultCustomerId}', to_jsonb('${cli}'::text)) where id='${tenant}'`);
  sql(`update tenants set settings = jsonb_set(jsonb_set(settings,'{caisses,0,prefs,printEnabled}','true'),'{caisses,0,prefs,autoPrint}','true') where id='${tenant}'`);
  for (let i = 0; i < 3; i++) { await p.goto(base + "/app/journee/ouverture"); const bt = await p.$("button:has-text('Ouvrir la journée')"); if (!bt) break; await bt.click(); await p.waitForTimeout(1500); }
  await p.goto(base + "/app/caisse"); await p.waitForTimeout(2000);
  await p.locator('button:has-text("Article auto")').first().click(); await p.waitForTimeout(400);
  await p.locator(".tk-pay button").first().click(); await p.waitForTimeout(4000);
  v("aperçu après encaissement : modèle Facture A4 proposé par la caisse", (await p.locator('select[aria-label="Modèle d\'édition"]').count()) === 1 && (await p.locator('select[aria-label="Modèle d\'édition"]').inputValue()) === "facture");
  v("bouton Envoyer par e-mail (client identifié)", (await p.locator("button:has-text('Envoyer par e-mail')").count()) === 1);
  const fr = p.frameLocator("iframe.apercu-frame");
  await p.waitForTimeout(1500);
  v("facture : 3 exemplaires (2 copies pour l'impression)", (await fr.locator(".dr-copie").count()) === 2);
  await p.screenshot({ path: CAP + "edition-apres-encaissement-1366.png" });
  await p.setViewportSize({ width: 1920, height: 1080 }); await p.waitForTimeout(500); await p.screenshot({ path: CAP + "edition-apres-encaissement-1920.png" });
  await p.setViewportSize({ width: 1366, height: 768 });
  await p.selectOption('select[aria-label="Modèle d\'édition"]', "ticket"); await p.waitForTimeout(1500);
  v("liste : retour au modèle ticket possible", (await p.locator("iframe.apercu-frame").getAttribute("src")).includes("apercu=1") && !(await p.locator("iframe.apercu-frame").getAttribute("src")).includes("facture"));
  // Facture d'un devis : A4 direct, exemplaires, e-mail, duplicata
  const prod = sql(`select id from products where tenant_id='${tenant}' and name='Article auto' and parent_id is null and stock>5 limit 1`);
  const num = +sql(`select coalesce(max(number),0)+1 from pieces_vente where tenant_id='${tenant}' and nature='devis'`);
  const ligne = JSON.stringify([{ productId: prod, name: "Article auto", sku: null, qty: 1, priceCents: 417, vatRate: 2000, remisePct: 0, done: 0 }]).replace(/'/g, "''");
  const did = sql(`insert into pieces_vente (tenant_id, nature, number, status, customer_id, customer_name, date, due_date, lines, total_ht_cents, total_tva_cents, total_ttc_cents, created_by, infos) values ('${tenant}','devis',${num},'envoye','${cli}','Client Test Édition',to_char(now(),'YYYY-MM-DD'),to_char(now()+interval '30 days','YYYY-MM-DD'),'${ligne}'::jsonb,417,83,500,'Démo','{"origine":"caisse"}') returning id`).split("\n")[0];
  await p.goto(base + `/app/ventes/devis/facturer?id=${did}`); await p.click("button:has-text('Générer la facture')"); await p.waitForTimeout(3500);
  v("après Générer la facture : A4 facture direct", /facture/i.test(await p.locator("body").innerText()) && /TOTAL TTC/i.test(await p.locator("body").innerText()) && !/DUPLICATA/.test(await p.locator("body").innerText()));
  v("facture de devis : 3 exemplaires et e-mail", (await p.locator(".dr-copie").count()) === 2 && (await p.locator("a:has-text('Envoyer par e-mail')").count()) === 1);
  await p.screenshot({ path: CAP + "facture-devis-a4-1366.png" });
  await p.reload(); await p.waitForTimeout(1500);
  v("réimpression = DUPLICATA", /DUPLICATA/.test(await p.locator("body").innerText()));
  sql(`update tenants set settings = jsonb_set(settings,'{caisses,0,prefs}','${sauve.replace(/'/g, "''")}'::jsonb) where id='${tenant}'`);
  sql(`update tenants set settings = jsonb_set(settings, '{caisses,0,sale,defaultCustomerId}', '""') where id='${tenant}'`);
  console.log(ko ? `${ko} KO` : "TOUT OK"); await b.close(); process.exit(0);
})();
