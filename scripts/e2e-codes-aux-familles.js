// Codes client et fournisseur automatiques, codes auxiliaires, familles comptables des articles. Espace jetable (copie du compte démo).
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const src = sql("select tenant_id from users where email='" + email + "'");
  const T = sql("select gen_random_uuid()"), U = sql("select gen_random_uuid()"), mail = `caux-${Date.now()}@caisse.test`;
  sql(`create temp table t as select * from tenants where id='${src}'; update t set id='${T}', name='Test codes aux'; insert into tenants select * from t; create temp table u as select * from users where email='${email}'; update u set id='${U}', tenant_id='${T}', email='${mail}'; insert into users select * from u;`);
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  try {
    await p.goto(base + "/connexion"); await p.fill("#email", mail); await p.fill("#password", mdp); await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
    // 1. Client : code et code auxiliaire générés
    await p.goto(base + "/app/clients/fiche"); await p.waitForTimeout(800);
    v("fiche client : champ code auxiliaire", await p.locator("#f-aux").count() === 1);
    await p.locator("label:has-text('Entreprise')").first().click(); await p.fill("input[name=companyName]", "Société Test Aux");
    await p.click("button:has-text('Enregistrer')"); await p.waitForTimeout(2000);
    const c = sql(`select code || '|' || coalesce(profile->>'codeAux','') from tiers where tenant_id='${T}' and name='Société Test Aux'`);
    const [cc, ca] = c.split("|");
    v("client : code automatique", /^CLI\d{6}$/.test(cc), cc); v("client : code auxiliaire automatique", /^C\d{5}$/.test(ca), ca);
    // 2. Fournisseur
    await p.goto(base + "/app/data/fournisseurs/fiche"); await p.waitForTimeout(800);
    await p.fill("input[name=name]", "Fournisseur Test Aux"); await p.click("button:has-text('Enregistrer')"); await p.waitForTimeout(2000);
    const f = sql(`select code || '|' || coalesce(profile->>'codeAux','') from tiers where tenant_id='${T}' and name='Fournisseur Test Aux'`);
    const [fc, fa] = f.split("|");
    v("fournisseur : code automatique", /^F\d{4}$/.test(fc), fc); v("fournisseur : code auxiliaire", /^F\d{5}$/.test(fa), fa);
    await p.goto(base + "/app/data/fournisseurs/fiche"); await p.fill("input[name=name]", "Fournisseur Deux"); await p.click("button:has-text('Enregistrer')"); await p.waitForTimeout(2000);
    const f2 = sql(`select code from tiers where tenant_id='${T}' and name='Fournisseur Deux'`);
    v("deuxième fournisseur : code suivant", f2 !== fc && /^F\d{4}$/.test(f2), f2);
    // 3. Familles comptables
    await p.goto(base + "/app/parametres/societe/familles-comptables"); await p.waitForTimeout(1000);
    const n0 = await p.locator("input[name=fc_code]").count();
    await p.locator("input[name=fc_code]").nth(n0 - 2).fill("serv"); await p.locator("input[name=fc_label]").nth(n0 - 2).fill("Prestations de services");
    await p.locator("input[name=fc_vente]").nth(n0 - 2).fill("706000"); await p.locator("input[name=fc_achat]").nth(n0 - 2).fill("604000");
    await p.click("button:has-text('Enregistrer')"); await p.waitForTimeout(1800);
    v("famille comptable créée", sql(`select compte_vente from familles_comptables where tenant_id='${T}' and code='SERV'`) === "706000");
    const pid = sql("select gen_random_uuid()");
    sql(`insert into products (id, tenant_id, name, sku, price_cents, vat_rate, type) values ('${pid}','${T}','Article test aux','AUX01',1000,2000,'goods')`);
    await p.goto(base + "/app/articles/fiche?id=" + pid); await p.waitForTimeout(1500);
    v("fiche article : liste des familles comptables", await p.locator("#a-familleComptable option[value=SERV]").count() === 1);
    await p.locator("button.tab:has-text('Tarification')").first().click(); await p.selectOption("#a-familleComptable", "SERV"); await p.click("button:has-text('Enregistrer')"); await p.waitForTimeout(2000);
    v("article rattaché", sql(`select profile->>'familleComptable' from products where id='${pid}'`) === "SERV");
    await p.goto(base + "/app/parametres/societe/familles-comptables"); await p.waitForTimeout(1000);
    v("suppression bloquée si rattachée", await p.locator("input[name^=fc_del_]").first().isDisabled());
    // 4. Réglages auxiliaires enregistrés
    await p.goto(base + "/app/parametres/societe/comptes"); await p.waitForTimeout(800);
    await p.fill("input[name=auxPrefixeClient]", "CL"); await p.click("button:has-text('Enregistrer')"); await p.waitForTimeout(1800);
    v("préfixe auxiliaire enregistré", sql(`select settings->'company'->'comptes'->>'auxPrefixeClient' from tenants where id='${T}'`) === "CL");
    // 5. Longueur des codes : borne, baisse refusée, agrandissement confirmé
    await p.goto(base + "/app/parametres/societe/clients"); await p.waitForTimeout(800);
    v("longueur : minimum = valeur actuelle (codes existants)", await p.locator("input[name=longueur]").getAttribute("min") === "6");
    await p.evaluate(() => { const i = document.querySelector("input[name=longueur]"); i.removeAttribute("min"); i.value = "4"; });
    await p.click("button:has-text('Enregistrer')"); await p.waitForTimeout(1500);
    v("baisse refusée", p.url().includes("longueur-baisse"));
    await p.goto(base + "/app/parametres/societe/clients"); await p.fill("input[name=longueur]", "8"); await p.click("button:has-text('Enregistrer')"); await p.waitForTimeout(1500);
    v("agrandissement sans confirmation refusé", p.url().includes("longueur-confirm"));
    await p.goto(base + "/app/parametres/societe/clients"); await p.fill("input[name=longueur]", "8"); await p.check("input[name=confirmLongueur]"); await p.click("button:has-text('Enregistrer')"); await p.waitForTimeout(1800);
    v("agrandissement confirmé", sql(`select settings->'company'->'clients'->>'longueur' from tenants where id='${T}'`) === "8");
    // 6. Longueur des comptes comptables
    await p.goto(base + "/app/parametres/societe/comptes"); await p.waitForTimeout(800);
    v("comptes : minimum = 6", await p.locator("input[name=longueur]").getAttribute("min") === "6");
    await p.fill("input[name=longueur]", "8"); await p.click("button:has-text('Enregistrer')"); await p.waitForTimeout(1500);
    v("comptes : agrandissement sans confirmation refusé", p.url().includes("compte-confirm"));
    await p.goto(base + "/app/parametres/societe/comptes"); await p.fill("input[name=longueur]", "8"); await p.check("input[name=confirmLongueur]"); await p.click("button:has-text('Enregistrer')"); await p.waitForTimeout(1800);
    v("comptes : longueur 8 enregistrée", sql(`select settings->'company'->'comptes'->>'longueur' from tenants where id='${T}'`) === "8");
    v("comptes : compte de ventes complété", sql(`select settings->'company'->'comptes'->'ventes'->>'2000' from tenants where id='${T}'`) === "70710000");
    v("comptes : famille complétée", sql(`select compte_vente from familles_comptables where tenant_id='${T}' and code='SERV'`) === "70600000");
    await p.goto(base + "/app/parametres/societe/comptes"); await p.waitForTimeout(800); await p.evaluate(() => { const i = document.querySelector("input[name=longueur]"); i.removeAttribute("min"); i.value = "7"; });
    await p.click("button:has-text('Enregistrer')"); await p.waitForTimeout(1500);
    v("comptes : baisse refusée", p.url().includes("compte-baisse"));
  } finally {
    await b.close();
    sql(`delete from tenants where id='${T}'`);
  }
  console.log(ko ? ko + " KO" : "TOUT OK"); process.exit(ko ? 1 : 0);
})();
