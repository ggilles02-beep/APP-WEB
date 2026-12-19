// Ordres de fabrication : création, bon, fin d'ordre (sortie des ingrédients, entrée du produit fini moins pertes), module réservé à la restauration. Espaces jetables.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [emailResto, mdp, emailDetail, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
function clone(email, nom) {
  const src = sql("select tenant_id from users where email='" + email + "'");
  const T = sql("select gen_random_uuid()"), U = sql("select gen_random_uuid()"), mail = `fab-${Math.random().toString(36).slice(2, 8)}@caisse.test`;
  sql(`create temp table t as select * from tenants where id='${src}'; update t set id='${T}', name='${nom}'; insert into tenants select * from t; create temp table u as select * from users where email='${email}'; update u set id='${U}', tenant_id='${T}', email='${mail}'; insert into users select * from u;`);
  return { T, mail };
}
(async () => {
  const R = clone(emailResto, "Test fab"), D = clone(emailDetail, "Test fab detail");
  const ins = (nom, cout, unite, stock) => sql(`insert into products (tenant_id, sku, name, price_cents, vat_rate, type, cost_cents, stock, profile) values ('${R.T}','K'||floor(random()*1e6)::int,'${nom}',500,1000,'produit',${cout},${stock},'{"unite":"${unite}"}'::jsonb) returning id`).split("\n")[0];
  const farine = ins("Farine", 150, "kg", 10), oeuf = ins("Oeuf", 30, "pièce", 100), huile = ins("Huile", 400, "L", 5), gateau = ins("Gateau fab", 0, "pièce", 0);
  const fid = sql(`insert into fiches_techniques (tenant_id, product_id, rendement, unite_rendement) values ('${R.T}','${gateau}',8,'portion') returning id`).split("\n")[0];
  sql(`insert into fiche_lignes (tenant_id, fiche_id, ingredient_id, qte, unite, position) values ('${R.T}','${fid}','${farine}',500,'g',0),('${R.T}','${fid}','${oeuf}',4,'pièce',1),('${R.T}','${fid}','${huile}',10,'cl',2)`);
  const stock = (id) => Number(sql(`select stock from products where id='${id}'`));
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  const login = async (mail) => { await p.goto(base + "/connexion"); await p.fill("#email", mail); await p.fill("#password", mdp); await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500); };
  try {
    await login(R.mail);
    await p.goto(base + "/app/stock/fabrication"); await p.waitForTimeout(1500);
    v("date prévue initialisée au jour", (await p.locator("input[name=datePrevue]").inputValue()) === new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" }));
    await p.selectOption("select[name=productId]", gateau); await p.fill("input[name=quantite]", "16");
    await p.click("button:has-text(\"Créer l'ordre\")"); await p.waitForTimeout(2000);
    v("ordre créé OF-AAAA-0001", /OF-\d{4}-0001/.test(await p.locator("body").innerText()));
    v("rien ne bouge au lancement", stock(farine) === 10 && stock(gateau) === 0);
    const oid = sql(`select id from ordres_fabrication where tenant_id='${R.T}'`);
    await p.goto(base + "/app/stock/fabrication/bon?id=" + oid); await p.waitForTimeout(1500);
    const bon = await p.locator("body").innerText();
    v("bon : 1 kg de farine, 8 pièces d'oeuf, 0,2 L d'huile", /Farine\s+1 kg/.test(bon) && /Oeuf\s+8 pièce/.test(bon) && /Huile\s+0,2 L/.test(bon), bon.replace(/\s+/g, " ").slice(0, 200));
    await p.goto(base + "/app/stock/fabrication"); await p.waitForTimeout(1200);
    await p.locator(".fab-fin input[name=pertes]").fill("2");
    await p.screenshot({ path: "/tmp/cap/fabrication-1366.png" });
    await p.click("button:has-text('Terminer')"); await p.waitForTimeout(2500);
    v("farine 10 → 9", stock(farine) === 9, String(stock(farine)));
    v("oeufs 100 → 92", stock(oeuf) === 92);
    v("huile 5 → 4,8", Math.abs(stock(huile) - 4.8) < 1e-9);
    v("gâteau 0 → 14 (16 produits - 2 pertes)", stock(gateau) === 14, String(stock(gateau)));
    v("4 mouvements liés à l'ordre", sql(`select count(*) from stock_movements where tenant_id='${R.T}' and piece like 'OF-%'`) === "4");
    v("ordre terminé, plus en cours", sql(`select statut from ordres_fabrication where id='${oid}'`) === "termine");
    await p.goto(base + "/app/stock/fabrication?statut=termine"); await p.waitForTimeout(1200);
    v("terminés du jour listés", /Terminé/.test(await p.locator("tbody").innerText()));
    await p.screenshot({ path: "/tmp/cap/fabrication-termines-1366.png" });
    v("pas de débordement", !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
    await login(D.mail);
    await p.goto(base + "/app/stock/fabrication"); await p.waitForTimeout(1500);
    v("détail : page redirigée", !/Ordres de fabrication/.test(await p.locator("h1").first().innerText().catch(() => "")));
  } finally { await b.close(); sql(`delete from tenants where id in ('${R.T}','${D.T}')`); }
  console.log(ko ? "ÉCHECS: " + ko : "TOUT OK"); process.exit(ko ? 1 : 0);
})();
