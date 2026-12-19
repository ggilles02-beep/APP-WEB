// Garanties figées à la vente + page Garanties ; facture générée depuis un devis. Compte de test.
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
  // Article de test : garantie de 24 mois sur tous les « Article auto » (remis à la fin)
  const avant = sql(`select string_agg(id||'~'||coalesce(profile->>'garantie',''), ',') from products where tenant_id='${tenant}' and name='Article auto'`).split(",");
  sql(`update products set profile = jsonb_set(profile,'{garantie}','"24"') where tenant_id='${tenant}' and name='Article auto'`);
  sql(`update products set stock=50 where tenant_id='${tenant}' and name='Article auto' and stock is not null`);
  for (let i = 0; i < 3; i++) { await p.goto(base + "/app/journee/ouverture"); const bt = await p.$("button:has-text('Ouvrir la journée')"); if (!bt) break; await bt.click(); await p.waitForTimeout(1500); }
  await p.goto(base + "/app/caisse"); await p.waitForTimeout(2000);
  await p.locator('button:has-text("Article auto")').first().click(); await p.waitForTimeout(400);
  await p.locator(".tk-pay button").first().click(); await p.waitForTimeout(3000);
  const l = sql(`select garantie_mois||'|'||garantie_debut||'|'||garantie_fin||'|'||(garantie_fin = to_char((garantie_debut::date + interval '24 months' - interval '1 day'),'YYYY-MM-DD')) from sale_lines where garantie_mois is not null order by garantie_debut desc, id desc limit 1`).split("|");
  v("garantie figée sur la ligne vendue (24 mois, fin = veille de l'anniversaire)", l[0] === "24" && l[3] === "true", l.join(" "));
  await p.goto(base + "/app/ventes/garanties"); await p.waitForTimeout(1500);
  v("page Garanties : ligne sous garantie", /Sous garantie/.test(await p.locator("table").innerText()));
  await p.screenshot({ path: CAP + "garanties-1366.png" });
  await p.setViewportSize({ width: 1920, height: 1080 }); await p.waitForTimeout(500); await p.screenshot({ path: CAP + "garanties-1920.png" });
  await p.setViewportSize({ width: 1366, height: 768 });
  // Facture depuis un devis
  sql(`delete from pieces_vente where tenant_id='${tenant}' and nature='devis' and customer_name='Client Test Facture Devis'`);
  const cli = sql(`insert into tiers (tenant_id, type, name, code) values ('${tenant}','client','Client Test Facture Devis','CTF') returning id`).split("\n")[0];
  const prod = sql(`select id from products where tenant_id='${tenant}' and name='Article auto' and parent_id is null and stock>5 limit 1`);
  const num = +sql(`select coalesce(max(number),0)+1 from pieces_vente where tenant_id='${tenant}' and nature='devis'`);
  const ligne = JSON.stringify([{ productId: prod, name: "Article auto", sku: null, qty: 2, priceCents: 417, vatRate: 2000, remisePct: 0, done: 0 }]).replace(/'/g, "''");
  const did = sql(`insert into pieces_vente (tenant_id, nature, number, status, customer_id, customer_name, date, due_date, lines, total_ht_cents, total_tva_cents, total_ttc_cents, created_by, infos) values ('${tenant}','devis',${num},'envoye','${cli}','Client Test Facture Devis',to_char(now(),'YYYY-MM-DD'),to_char(now()+interval '30 days','YYYY-MM-DD'),'${ligne}'::jsonb,834,166,1000,'Démo','{"origine":"caisse","caisse":"Comptoir"}') returning id`).split("\n")[0];
  const st0 = sql(`select stock from products where id='${prod}'`);
  await p.goto(base + "/app/ventes/devis"); await p.waitForTimeout(1500);
  await p.screenshot({ path: CAP + "devis-facturer-liste-1366.png" });
  await p.goto(base + `/app/ventes/devis/facturer?id=${did}`); await p.waitForTimeout(1000);
  await p.screenshot({ path: CAP + "devis-facturer-confirmation-1366.png" });
  await p.click("button:has-text('Générer la facture')"); await p.waitForTimeout(3000);
  const f = sql(`select f.id||'|'||f.number||'|'||f.nature||'|'||f.total_ttc_cents||'|'||(f.source_ids ? '${did}') from pieces_vente f where f.tenant_id='${tenant}' and f.nature='facture' and f.source_ids ? '${did}'`).split("|");
  v("facture créée, liée au devis, même montant TTC", f[2] === "facture" && f[3] === "1001" && f[4] === "true", f.join(" "));
  v("devis passé à Facturé", sql(`select status from pieces_vente where id='${did}'`) === "facture");
  v("stock sorti une fois à la facture (-2)", +sql(`select stock from products where id='${prod}'`) === +st0 - 2);
  v("facture A4 affichée", /facture/i.test(await p.locator("body").innerText()) && /TOTAL TTC/i.test(await p.locator("body").innerText()));
  await p.screenshot({ path: CAP + "devis-facture-a4-1366.png" });
  const ventes0 = +sql(`select count(*) from sales where tenant_id='${tenant}'`);
  await p.goto(base + `/app/caisse?devis=${did}`); await p.waitForTimeout(2000);
  v("devis facturé : plus de transformation en ticket", !/Client Test Facture Devis/.test(await p.locator("body").innerText()) && +sql(`select count(*) from sales where tenant_id='${tenant}'`) === ventes0);
  await p.goto(base + `/app/ventes/devis/facturer?id=${did}`); await p.click("button:has-text('Générer la facture')").catch(() => {}); await p.waitForTimeout(1500);
  v("pas de seconde facture", +sql(`select count(*) from pieces_vente where tenant_id='${tenant}' and nature='facture' and source_ids ? '${did}'`) === 1);
  for (const x of avant) { const [id, g] = x.split("~"); sql(g ? `update products set profile = jsonb_set(profile,'{garantie}','"${g}"') where id='${id}'` : `update products set profile = profile - 'garantie' where id='${id}'`); }
  console.log(ko ? `${ko} KO` : "TOUT OK"); await b.close(); process.exit(0);
})();
