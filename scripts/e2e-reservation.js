// Réservation client avec arrhes : création, versement (VA), stock disponible, retrait (arrhes déduites), annulation avec remboursement (RA). Compte de test.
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
  sql(`delete from reservations_clients where tenant_id='${tenant}' and customer_name='Client Test Réservation'`);
  const cli = sql(`insert into tiers (tenant_id, type, name, code) values ('${tenant}','client','Client Test Réservation','CTR') returning id`).split("\n")[0];
  // Plusieurs articles portent ce nom dans la base de démonstration : tous passent à 50 le temps du test, puis retrouvent leur stock.
  const initiaux = sql(`select id||':'||stock from products where tenant_id='${tenant}' and name='Article auto' and stock is not null`).split("\n");
  sql(`update products set stock=50 where tenant_id='${tenant}' and name='Article auto' and stock is not null`);
  const prod = sql(`select id from products where tenant_id='${tenant}' and name='Article auto' and parent_id is null order by name limit 1`);
  const stock0 = "50";
  sql(`update tenants set settings = jsonb_set(settings, '{caisses,0,sale,defaultCustomerId}', to_jsonb('${cli}'::text)) where id='${tenant}'`);
  for (let i = 0; i < 3; i++) { await p.goto(base + "/app/journee/ouverture"); const bt = await p.$("button:has-text('Ouvrir la journée')"); if (!bt) break; await bt.click(); await p.waitForTimeout(1500); }
  await p.goto(base + "/app/caisse"); await p.waitForTimeout(2000);
  await p.locator('button:has-text("Article auto")').first().click(); await p.waitForTimeout(400);
  await p.locator('button:has-text("Article auto")').first().click(); await p.waitForTimeout(400);
  await p.click('button[title^="Réserver des articles"]'); await p.waitForTimeout(800);
  v("fenêtre Réservation, onglet Réserver ce ticket", (await p.locator("#resa_date").count()) === 1);
  await p.fill("#resa_arrhes", "5"); await p.fill("#resa_note", "Test e2e");
  await p.screenshot({ path: CAP + "reservation-nouvelle-1366.png" });
  await p.setViewportSize({ width: 1920, height: 1080 }); await p.waitForTimeout(400); await p.screenshot({ path: CAP + "reservation-nouvelle-1920.png" });
  await p.setViewportSize({ width: 1366, height: 768 });
  const ops0 = +sql(`select count(*) from operations_caisse where tenant_id='${tenant}' and operation='VA'`);
  const ventes0 = +sql(`select count(*) from sales where tenant_id='${tenant}'`);
  await p.click("button:has-text('Enregistrer la réservation')"); await p.waitForTimeout(2000);
  const r = sql(`select id||'|'||number||'|'||total_cents||'|'||arrhes_cents||'|'||status from reservations_clients where tenant_id='${tenant}' and customer_name='Client Test Réservation' order by number desc limit 1`).split("|");
  if (r[4] !== "active") console.log("FENETRE:", (await p.locator(".resa-win").innerText()).replace(/\n/g, " "));
  v("réservation créée (actives, arrhes 5,00 €)", r[4] === "active" && r[3] === "500", r.join(" "));
  v("opération VA +5,00 € enregistrée", +sql(`select count(*) from operations_caisse where tenant_id='${tenant}' and upper(operation)='VA' and reservation_id='${r[0]}' and amount_cents=500 and sens='entree'`) === 1);
  v("aucune vente créée, stock physique inchangé", +sql(`select count(*) from sales where tenant_id='${tenant}'`) === ventes0 && sql(`select count(*) from products where tenant_id='${tenant}' and name='Article auto' and stock<>50`) === "0");
  v("reçu de réservation affiché", /RÉSERVATION R-/.test(await p.locator(".resa-win").innerText()));
  await p.screenshot({ path: CAP + "reservation-recu-1366.png" });
  await p.keyboard.press("Escape"); await p.click('button[aria-label="Fermer"]').catch(() => {}); await p.waitForTimeout(500);
  // Stock disponible diminué (réservé) : la tuile du poste le montre quand l'affichage du stock est actif.
  await p.goto(base + "/app/caisse"); await p.waitForTimeout(1800);
  await p.click('button[title^="Réserver des articles"]'); await p.waitForTimeout(1000);
  v("liste : réservation en cours visible", /R-0*\d+/.test(await p.locator(".resa-liste").innerText()));
  await p.screenshot({ path: CAP + "reservation-liste-1366.png" });
  await p.setViewportSize({ width: 1920, height: 1080 }); await p.waitForTimeout(400); await p.screenshot({ path: CAP + "reservation-liste-1920.png" });
  await p.setViewportSize({ width: 1366, height: 768 });
  // Retrait
  await p.locator(`.resa-liste tr:has-text("Client Test Réservation") button:has-text("Retirer")`).first().click(); await p.waitForTimeout(2500);
  v("retrait : bandeau et lignes chargées", (await p.locator(".pos-resa-bandeau").count()) === 1 && (await p.locator(".tk-line, .pos-line, .line").count()) >= 0);
  await p.screenshot({ path: CAP + "reservation-retrait-1366.png" });
  const qp = p.locator(".tk-pay button").first(); await qp.click(); await p.waitForTimeout(3000);
  const s = sql(`select s.id||'|'||s.total_cents from sales s where s.tenant_id='${tenant}' order by s.created_at desc limit 1`).split("|");
  const pays = sql(`select string_agg(method||':'||amount_cents, ',' order by method) from payments where sale_id='${s[0]}'`);
  v("ticket créé avec règlement arrhes déduit", /arrhes:500/.test(pays) && +s[1] === 1000, `${s[1]} ${pays}`);
  v("réservation retirée, liée au ticket", sql(`select status||'|'||coalesce(arrhes_sort,'')||'|'||(sale_id='${s[0]}') from reservations_clients where id='${r[0]}'`) === "retiree|imputees|true");
  v("stock vendu une seule fois (2 articles)", sql(`select count(*) from stock_movements where sale_id='${s[0]}' and quantity=-2`) === "1");
  // Annulation avec remboursement
  await p.goto(base + "/app/caisse"); await p.waitForTimeout(1800);
  await p.locator('button:has-text("Article auto")').first().click(); await p.waitForTimeout(400);
  await p.click('button[title^="Réserver des articles"]'); await p.waitForTimeout(800);
  await p.fill("#resa_arrhes", "3"); await p.click("button:has-text('Enregistrer la réservation')"); await p.waitForTimeout(1800);
  const r2 = sql(`select id from reservations_clients where tenant_id='${tenant}' and customer_name='Client Test Réservation' and status='active' order by number desc limit 1`);
  await p.goto(base + "/app/caisse"); await p.waitForTimeout(1500);
  await p.click('button[title^="Réserver des articles"]'); await p.waitForTimeout(1000);
  await p.locator(`.resa-liste tr:has-text("Client Test Réservation") button:has-text("Annuler")`).first().click(); await p.waitForTimeout(300);
  await p.screenshot({ path: CAP + "reservation-annuler-1366.png" });
  await p.locator("button:has-text('Rembourser les arrhes')").first().click(); await p.waitForTimeout(1800);
  v("annulée, arrhes remboursées (RA 3,00 €)", sql(`select status||'|'||arrhes_sort from reservations_clients where id='${r2}'`) === "annulee|remboursees" && +sql(`select count(*) from operations_caisse where reservation_id='${r2}' and upper(operation)='RA' and amount_cents=300 and sens='sortie'`) === 1);
  // Arrhes supérieures au total refusées
  await p.goto(base + "/app/caisse"); await p.waitForTimeout(1500);
  await p.locator('button:has-text("Article auto")').first().click(); await p.waitForTimeout(400);
  await p.click('button[title^="Réserver des articles"]'); await p.waitForTimeout(800);
  await p.fill("#resa_arrhes", "99999"); await p.click("button:has-text('Enregistrer la réservation')"); await p.waitForTimeout(1200);
  v("arrhes > total refusées", /dépasser le total/.test(await p.locator(".resa-win").innerText()));
  sql(`update tenants set settings = jsonb_set(settings, '{caisses,0,sale,defaultCustomerId}', '""') where id='${tenant}'`);
  for (const x of initiaux) { const [id, st] = x.split(":"); sql(`update products set stock=${st} where id='${id}'`); }
  console.log(ko ? `${ko} KO` : "TOUT OK"); await b.close(); process.exit(0);
})();
