// Fiches techniques : onglet Recette, coût de revient, allergènes dérivés, alerte de prix d'achat, module réservé à la restauration. Espaces jetables.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [emailResto, mdp, emailDetail, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
function clone(email, nom) {
  const src = sql("select tenant_id from users where email='" + email + "'");
  const T = sql("select gen_random_uuid()"), U = sql("select gen_random_uuid()"), mail = `ft-${Math.random().toString(36).slice(2, 8)}@caisse.test`;
  sql(`create temp table t as select * from tenants where id='${src}'; update t set id='${T}', name='${nom}'; insert into tenants select * from t; create temp table u as select * from users where email='${email}'; update u set id='${U}', tenant_id='${T}', email='${mail}'; insert into users select * from u;`);
  return { T, mail };
}
(async () => {
  const R = clone(emailResto, "Test fiches"), D = clone(emailDetail, "Test fiches detail");
  const ins = (T, nom, prix, cout, unite, all) => sql(`insert into products (tenant_id, sku, name, price_cents, vat_rate, type, cost_cents, profile) values ('${T}','K'||floor(random()*1e6)::int,'${nom}',${prix},1000,'produit',${cout},'{"unite":"${unite}"${all ? `,"allergenes14":"${all}"` : ""}}'::jsonb) returning id`).split("\n")[0];
  const farine = ins(R.T, "Farine", 0, 150, "kg", "gluten"), oeuf = ins(R.T, "Oeuf", 0, 30, "pièce", "oeufs"), huile = ins(R.T, "Huile", 0, 400, "L", "");
  const gateau = ins(R.T, "Gateau test", 500, 0, "pièce", "");
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  const login = async (mail) => { await p.goto(base + "/connexion"); await p.fill("#email", mail); await p.fill("#password", mdp); await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500); };
  try {
    await login(R.mail);
    await p.goto(base + "/app/articles/fiche?id=" + gateau); await p.waitForTimeout(1800);
    v("onglet Recette présent (restauration)", (await p.locator("button[role=tab]:has-text('Recette')").count()) === 1);
    await p.click("button[role=tab]:has-text('Recette')");
    for (let i = 0; i < 3; i++) await p.click("button:has-text('Ajouter un ingrédient')");
    const lignes = p.locator(".rc-table tbody tr");
    const rempl = async (i, id, q, u) => { await lignes.nth(i).locator("select").first().selectOption(id); await lignes.nth(i).locator("input.rc-n").fill(q); await lignes.nth(i).locator("select").nth(1).selectOption(u); };
    await rempl(0, farine, "500", "g"); await rempl(1, oeuf, "4", "pièce"); await rempl(2, huile, "10", "cl");
    await p.locator(".rc-params label:has-text('Rendement') input").fill("8");
    await p.locator("input[name=all_lait]").check();
    await p.waitForTimeout(300);
    const res = await p.locator(".rc-res").innerText();
    v("coût par portion calculé à l'écran (0,29 €)", /0,29 €/.test(res), res.replace(/\n/g, " "));
    await p.screenshot({ path: "/tmp/cap/fiche-technique-1366.png" });
    await p.click("button:has-text('Appliquer le prix conseillé')");
    await p.locator("button.btn-primary:has-text('Enregistrer')").first().click(); await p.waitForTimeout(2500);
    v("fiche enregistrée avec 3 lignes", sql(`select count(*) from fiche_lignes where tenant_id='${R.T}'`) === "3");
    v("coût de revient reporté sur l'article (29)", sql(`select profile->>'revientCents' from products where id='${gateau}'`) === "29");
    v("prix conseillé appliqué (> 0,29 € TTC)", Number(sql(`select price_cents from products where id='${gateau}'`)) > 29 && Number(sql(`select price_cents from products where id='${gateau}'`)) !== 500);
    v("allergène du lait enregistré", /lait/.test(sql(`select profile->>'allergenes14' from products where id='${gateau}'`)));
    await p.goto(base + "/app/articles/recettes"); await p.waitForTimeout(1500);
    const tx = await p.locator("body").innerText();
    v("liste : gâteau avec allergènes dérivés", /Gateau test/.test(tx) && /Gluten/.test(tx) && /Œufs/.test(tx) && /Lait/.test(tx));
    sql(`update products set cost_cents=300 where id='${farine}'`);
    await p.goto(base + "/app/articles/recettes"); await p.waitForTimeout(1500);
    v("alerte quand un prix d'achat change", /1 fiche\(s\) ont un coût de revient différent/.test(await p.locator("body").innerText()));
    await p.screenshot({ path: "/tmp/cap/fiches-techniques-1366.png" });
    await p.click("button:has-text('Enregistrer les nouveaux coûts')"); await p.waitForTimeout(2000);
    v("nouveaux coûts enregistrés, alerte disparue", !/ont un coût de revient différent/.test(await p.locator("body").innerText()) && sql(`select profile->>'revientCents' from products where id='${gateau}'`) === "39");
    await p.goto(base + "/app/articles/fiche?id=" + gateau); await p.waitForTimeout(1500);
    v("fiche : pas de débordement horizontal", !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
    // Détail : rien de visible
    await login(D.mail);
    await p.goto(base + "/app/articles/fiche"); await p.waitForTimeout(1500);
    v("détail : pas d'onglet Recette", (await p.locator("button[role=tab]:has-text('Recette')").count()) === 0);
    await p.goto(base + "/app/articles/recettes"); await p.waitForTimeout(1500);
    v("détail : page Fiches techniques redirigée", !/Fiches techniques/.test(await p.locator("h1").first().innerText().catch(() => "")));
    await p.goto(base + "/app/parametres"); await p.waitForTimeout(1500);
    v("détail : pas de case Fiches techniques dans Choix des modules", !/Fiches techniques/.test(await p.locator("body").innerText()));
    v("détail : pas de menu Fiches techniques", !/Fiches techniques/.test(await p.evaluate(() => document.body.innerText)));
  } finally { await b.close(); sql(`delete from tenants where id in ('${R.T}','${D.T}')`); }
  console.log(ko ? "ÉCHECS: " + ko : "TOUT OK"); process.exit(ko ? 1 : 0);
})();
