// Traiteur : événement, lignes, devis, bon de production, liste de courses (sous-recette développée), ordres de fabrication, module réservé à la restauration.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [emailResto, mdp, emailDetail, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
function clone(email, nom) {
  const src = sql("select tenant_id from users where email='" + email + "'");
  const T = sql("select gen_random_uuid()"), U = sql("select gen_random_uuid()"), mail = `trt-${Math.random().toString(36).slice(2, 8)}@caisse.test`;
  sql(`create temp table t as select * from tenants where id='${src}'; update t set id='${T}', name='${nom}'; insert into tenants select * from t; create temp table u as select * from users where email='${email}'; update u set id='${U}', tenant_id='${T}', email='${mail}'; insert into users select * from u;`);
  return { T, mail };
}
(async () => {
  const R = clone(emailResto, "Test traiteur"), D = clone(emailDetail, "Test traiteur detail");
  const ins = (nom, prix, cout, unite, stock) => sql(`insert into products (tenant_id, sku, name, price_cents, vat_rate, type, cost_cents, stock, profile) values ('${R.T}','K'||floor(random()*1e6)::int,'${nom}',${prix},1000,'produit',${cout},${stock},'{"unite":"${unite}"}'::jsonb) returning id`).split("\n")[0];
  const farine = ins("Farine", 0, 150, "kg", 0.2), pate = ins("Pate", 0, 0, "kg", 0), tarte = ins("Tarte", 1200, 0, "pièce", 0);
  const f1 = sql(`insert into fiches_techniques (tenant_id, product_id, rendement, unite_rendement) values ('${R.T}','${pate}',1,'kg') returning id`).split("\n")[0];
  sql(`insert into fiche_lignes (tenant_id, fiche_id, ingredient_id, qte, unite, position) values ('${R.T}','${f1}','${farine}',600,'g',0)`);
  const f2 = sql(`insert into fiches_techniques (tenant_id, product_id, rendement, unite_rendement) values ('${R.T}','${tarte}',6,'pièce') returning id`).split("\n")[0];
  sql(`insert into fiche_lignes (tenant_id, fiche_id, ingredient_id, qte, unite, position) values ('${R.T}','${f2}','${pate}',300,'g',0)`);
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  const login = async (mail) => { await p.goto(base + "/connexion"); await p.fill("#email", mail); await p.fill("#password", mdp); await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500); };
  try {
    await login(R.mail);
    await p.goto(base + "/app/stock/traiteur"); await p.waitForTimeout(1500);
    const auj = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
    v("date de l'événement et filtre du = jour", (await p.locator("form.trt-form input[type=date]").inputValue()) === auj && (await p.locator("form[data-filtres] input[name=du]").inputValue()) === auj);
    await p.fill("input[name=nom]", "Mariage Dupont"); await p.fill("input[name=convives]", "50");
    await p.click("button:has-text(\"Créer l'événement\")"); await p.waitForTimeout(2500);
    v("fiche événement ouverte EV-AAAA-0001", /EV-\d{4}-0001/.test(await p.locator("h1").first().innerText()));
    await p.selectOption("form:has(input[name=qte]) select[name=productId]", tarte); await p.fill("form:has(input[name=qte]) input[name=qte]", "12");
    await p.click("button:has-text('Ajouter la ligne')"); await p.waitForTimeout(2000);
    const tx = await p.locator("body").innerText();
    v("total 144 € et 2,88 € par convive", /144,00 €/.test(tx) && /2,88 € par convive/.test(tx), "");
    await p.screenshot({ path: "/tmp/cap/traiteur-fiche-1366.png" });
    await p.goto(base + "/app/stock/traiteur/production?id=" + sql(`select id from evenements_traiteur where tenant_id='${R.T}'`)); await p.waitForTimeout(1500);
    const pr = await p.locator("body").innerText();
    v("courses : 12 tartes = 2 lots = 0,6 kg de pâte = 0,36 kg de farine, pâte non listée", /Farine\s+0,36 kg/.test(pr) && !/\bPate\s+0/.test(pr) && /0,16 kg/.test(pr), pr.replace(/\s+/g, " ").slice(-200));
    await p.screenshot({ path: "/tmp/cap/traiteur-production-1366.png" });
    await p.click("button:has-text('Créer les ordres de fabrication')"); await p.waitForTimeout(2500);
    v("ordre de fabrication créé", sql(`select count(*) from ordres_fabrication where tenant_id='${R.T}'`) === "1");
    await p.click("button:has-text('Créer les ordres de fabrication')"); await p.waitForTimeout(2000);
    v("pas de doublon au second clic", sql(`select count(*) from ordres_fabrication where tenant_id='${R.T}'`) === "1");
    await p.goto(base + "/app/stock/traiteur/devis?id=" + sql(`select id from evenements_traiteur where tenant_id='${R.T}'`)); await p.waitForTimeout(1500);
    v("devis : total TTC et TVA", /144,00 €/.test(await p.locator("body").innerText()) && /TVA 10 %/.test(await p.locator("body").innerText()));
    await p.goto(base + "/app/stock/traiteur/fiche?id=" + sql(`select id from evenements_traiteur where tenant_id='${R.T}'`)); await p.waitForTimeout(1200);
    await p.click("button:has-text('Passer en « Confirmé »')"); await p.waitForTimeout(1800);
    sql(`insert into tiers (tenant_id, type, name) values ('${R.T}','client','Client Dupont')`);
    await p.goto(base + "/app/stock/traiteur/fiche?id=" + sql(`select id from evenements_traiteur where tenant_id='${R.T}'`)); await p.waitForTimeout(1200);
    await p.click("button:has-text('Créer la commande')"); await p.waitForTimeout(1800);
    v("sans client : refusé", /Choisis un client/.test(await p.locator("body").innerText()));
    await p.selectOption("form:has(input[name=nom]) select[name=clientId]", { label: "Client Dupont" }); await p.click("button:has-text('Enregistrer')"); await p.waitForTimeout(1800);
    await p.click("button:has-text('Créer le devis de vente')"); await p.waitForTimeout(1800);
    await p.click("button:has-text('Créer la commande')"); await p.waitForTimeout(2000);
    v("commande de vente créée, total 144 € TTC", sql(`select count(*) from pieces_vente where tenant_id='${R.T}' and nature='commande' and total_ttc_cents between 14390 and 14410`) === "1");
    v("devis de vente créé", sql(`select count(*) from pieces_vente where tenant_id='${R.T}' and nature='devis' and total_ttc_cents between 14390 and 14410`) === "1");
    v("événement confirmé et lié aux pièces", sql(`select statut||':'||(commande_doc_id is not null)||':'||(devis_doc_id is not null) from evenements_traiteur where tenant_id='${R.T}'`) === "confirme:true:true");
    await p.screenshot({ path: "/tmp/cap/traiteur-pieces-1366.png" });
    await p.click(".trt-actions a:has-text('Commande ')"); await p.waitForTimeout(2000);
    v("la commande s'ouvre dans la vente négoce (acompte possible)", /Dupont/.test(await p.locator("body").innerText()) && /\/app\/negoce\/fiche/.test(p.url()));
    v("statut confirmé", sql(`select statut from evenements_traiteur where tenant_id='${R.T}'`) === "confirme");
    v("pas de débordement", !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
    await login(D.mail);
    await p.goto(base + "/app/stock/traiteur"); await p.waitForTimeout(1500);
    v("détail : page redirigée", !/Traiteur/.test(await p.locator("h1").first().innerText().catch(() => "")));
  } finally { await b.close(); sql(`delete from tenants where id in ('${R.T}','${D.T}')`); }
  console.log(ko ? "ÉCHECS: " + ko : "TOUT OK"); process.exit(ko ? 1 : 0);
})();
