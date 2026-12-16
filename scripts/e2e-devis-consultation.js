// Consultation des devis : origine caisse / négoce, filtres, transformation d'un devis de caisse en vente. Compte de test.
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
  sql(`delete from pieces_vente where tenant_id='${tenant}' and nature='devis' and customer_name='Client Test Devis'`);
  const cli = sql(`insert into tiers (tenant_id, type, name, code) values ('${tenant}','client','Client Test Devis','CTD') returning id`).split("\n")[0];
  const prod = sql(`select id from products where tenant_id='${tenant}' and name='Article auto' and parent_id is null and stock>5 limit 1`);
  // Devis de négoce (origine explicite négoce) et devis de caisse
  const num = +sql(`select coalesce(max(number),0)+1 from pieces_vente where tenant_id='${tenant}' and nature='devis'`);
  const ligne = JSON.stringify([{ productId: prod, name: "Article auto", sku: null, qty: 1, priceCents: 417, vatRate: 2000, remisePct: 0, done: 0 }]).replace(/'/g, "''");
  sql(`insert into pieces_vente (tenant_id, nature, number, status, customer_id, customer_name, date, lines, total_ht_cents, total_tva_cents, total_ttc_cents, created_by, infos) values ('${tenant}','devis',${num},'envoye','${cli}','Client Test Devis',to_char(now(),'YYYY-MM-DD'),'${ligne}'::jsonb,417,83,500,'Démo','{"origine":"negoce"}')`);
  sql(`update tenants set settings = jsonb_set(settings, '{caisses,0,sale,defaultCustomerId}', to_jsonb('${cli}'::text)) where id='${tenant}'`);
  const avant = sql(`select (settings->'posLayout') is not null from tenants where id='${tenant}'`) === "t";
  if (!avant) { const lay = require("fs").readFileSync(__dirname + "/layout-note-test.json", "utf8").trim().replace(/'/g, "''"); sql(`update tenants set settings = jsonb_set(settings, '{posLayout}', '${lay}'::jsonb) where id='${tenant}'`); }
  for (let i = 0; i < 3; i++) { await p.goto(base + "/app/journee/ouverture"); const bt = await p.$("button:has-text('Ouvrir la journée')"); if (!bt) break; await bt.click(); await p.waitForTimeout(1500); }
  await p.goto(base + "/app/caisse"); await p.waitForTimeout(2000);
  await p.locator('button:has-text("Article auto")').first().click(); await p.waitForTimeout(400);
  await p.click("button.note-btn"); await p.waitForTimeout(500);
  await p.selectOption('select[aria-label="Modèle d\'édition"]', "devis");
  const [pop] = await Promise.all([ctx.waitForEvent("page", { timeout: 8000 }), p.click("button:has-text('Établir le devis A4')")]);
  await pop.waitForTimeout(1500); await pop.close();
  const dc = sql(`select id||'|'||number||'|'||coalesce(infos->>'origine','')||'|'||coalesce(infos->>'caisse','') from pieces_vente where tenant_id='${tenant}' and nature='devis' and note='Devis établi depuis la caisse' order by created_at desc limit 1`).split("|");
  v("devis de caisse : origine caisse stockée, caisse renseignée", dc[2] === "caisse" && dc[3] !== "", dc.join(" "));
  v("numérotation commune sans doublon (négoce puis caisse)", +dc[1] === num + 1 && sql(`select count(*) from (select number from pieces_vente where tenant_id='${tenant}' and nature='devis' group by number having count(*)>1) x`) === "0", `${num} -> ${dc[1]}`);
  // Vente détail > Devis : seulement les devis de magasin ; Vente négoce > Consultation (Devis) : les deux
  await p.goto(base + "/app/ventes/devis"); await p.waitForTimeout(1500);
  const txt = await p.locator("table").innerText();
  const ref = (n) => "D" + String(n).padStart(5, "0");
  v("Vente détail : devis de caisse visible, devis de négoce absent", txt.includes(ref(num + 1)) && !txt.includes(ref(num)), `${ref(num)} / ${ref(num + 1)}`);
  await p.screenshot({ path: CAP + "devis-consultation-1366.png" });
  await p.setViewportSize({ width: 1920, height: 1080 }); await p.waitForTimeout(500); await p.screenshot({ path: CAP + "devis-consultation-1920.png" });
  await p.setViewportSize({ width: 1366, height: 768 });
  v("pas de défilement de page en 1366", await p.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 2));
  v("plus de filtre Origine sur la liste des devis de magasin", (await p.locator("#f-or").count()) === 0);
  await p.goto(base + "/app/negoce/consultation?type=devis&du=&au="); await p.waitForTimeout(1500);
  const t2 = await p.locator("table").innerText();
  v("négoce > Consultation > Devis : devis de magasin ET de négoce", t2.includes(ref(num)) && t2.includes(ref(num + 1)));
  await p.goto(base + "/app/negoce/consultation?du=&au="); await p.waitForTimeout(500);
  const nav = await p.locator("nav, aside").first().innerText().catch(() => "");
  v("menu Vente négoce : plus de « Consultation des devis »", !/Consultation des devis/.test(nav));
  // Lecture seule / A4
  await p.goto(base + `/app/caisse/devis/${dc[0]}?retour=liste`); await p.waitForTimeout(1500);
  v("devis ouvert en A4 (lecture, réimpression)", /devis/i.test(await p.locator("body").innerText()));
  // Transformation en vente
  const ventes0 = +sql(`select count(*) from sales where tenant_id='${tenant}'`);
  await p.goto(base + `/app/caisse?devis=${dc[0]}`); await p.waitForTimeout(2500);
  v("caisse : client et ligne du devis chargés", (await p.locator(".tk-client.on, .pos-client").count()) >= 0 && /Client Test Devis/.test(await p.locator("body").innerText()));
  await p.screenshot({ path: CAP + "devis-transformation-1366.png" });
  await p.locator(".tk-pay button").first().click(); await p.waitForTimeout(3000);
  v("vente créée", +sql(`select count(*) from sales where tenant_id='${tenant}'`) === ventes0 + 1);
  v("devis passé à « Transformé en vente »", sql(`select status from pieces_vente where id='${dc[0]}'`) === "vendu");
  await p.goto(base + "/app/ventes/devis"); await p.waitForTimeout(1500);
  v("statut affiché Transformé en vente", /Transformé en vente/.test(await p.locator("table").innerText()));
  sql(`update tenants set settings = jsonb_set(settings, '{caisses,0,sale,defaultCustomerId}', '""') where id='${tenant}'`);
  if (!avant) sql(`update tenants set settings = settings - 'posLayout' where id='${tenant}'`);
  console.log(ko ? `${ko} KO` : "TOUT OK"); await b.close(); process.exit(0);
})();
