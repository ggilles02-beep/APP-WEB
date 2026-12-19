// Opérations de caisse : plusieurs modes de paiement par opération. Espace jetable (copie du compte démo).
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const src = sql("select tenant_id from users where email='" + email + "'");
  const T = sql("select gen_random_uuid()"), U = sql("select gen_random_uuid()"), mail = `opm-${Date.now()}@caisse.test`;
  sql(`create temp table t as select * from tenants where id='${src}'; update t set id='${T}', name='Test ops modes'; insert into tenants select * from t; create temp table u as select * from users where email='${email}'; update u set id='${U}', tenant_id='${T}', email='${mail}'; insert into users select * from u;`);
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();

  try {
    await p.goto(base + "/connexion"); await p.fill("#email", mail); await p.fill("#password", mdp); await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
    await p.goto(base + "/app/parametres/operations-caisse"); await p.waitForTimeout(800);
    // création : cocher espèces et carte
    await p.fill("input[name=n_label]", "Achat bon test"); await p.fill("input[name=n_abrev]", "ABT");
    await p.locator(".ops-creer summary").click(); await p.locator(".ops-creer input[value=cb]").check();
    await p.click(".ops-creer button:has-text('Créer')"); await p.waitForTimeout(1800);
    const ops = () => JSON.parse(sql(`select settings->'company'->'operationsCaisse' from tenants where id='${T}'`) || "[]");
    const o = ops().find((x) => x.abrev === "ABT");
    v("opération créée avec 2 modes", o && o.modes && o.modes.join() === "especes,cb", JSON.stringify(o && o.modes));
    // modification : décocher espèces, cocher chèque
    await p.goto(base + "/app/parametres/operations-caisse"); await p.waitForTimeout(800);
    const row = p.locator(`tr[data-code="${o.code}"]`);
    await row.locator("summary").click(); await row.locator("input[value=especes]").uncheck(); await row.locator("input[value=cheque]").check();
    await p.click("button:has-text('Enregistrer')"); await p.waitForTimeout(1800);
    v("modes modifiés", ops().find((x) => x.abrev === "ABT").modes.join() === "cb,cheque", JSON.stringify(ops().find((x) => x.abrev === "ABT").modes));
    // aucun mode coché : refusé
    await p.goto(base + "/app/parametres/operations-caisse"); await p.waitForTimeout(800);
    const row2 = p.locator(`tr[data-code="${o.code}"]`);
    await row2.locator("summary").click(); await row2.locator("input[value=cb]").uncheck(); await row2.locator("input[value=cheque]").uncheck();
    await p.click("button:has-text('Enregistrer')"); await p.waitForTimeout(1500);
    v("aucun mode : refusé", (await p.locator(".error").count()) > 0 && ops().find((x) => x.abrev === "ABT").modes.join() === "cb,cheque");
    // import CSV avec plusieurs modes
    require("fs").writeFileSync("/tmp/ops-modes.csv", "IMP;Import test;entree;especes|cb\n");
    await p.goto(base + "/app/parametres/operations-caisse"); await p.setInputFiles("input[name=fichier]", "/tmp/ops-modes.csv"); await p.click("button:has-text('Importer')"); await p.waitForTimeout(1800);
    const imp = ops().find((x) => x.abrev === "IMP");
    v("import CSV : 2 modes", imp && imp.modes && imp.modes.join() === "especes,cb", JSON.stringify(imp));
    // ancien format : règlement au choix = tous les modes
    const ancien = ops().find((x) => x.reglementLibre);
    if (ancien) { await p.goto(base + "/app/parametres/operations-caisse"); const n = await p.locator(`tr[data-code="${ancien.code}"] input[type=checkbox][name$=_modes]:checked`).count(); v("ancien « au choix » = tous les modes cochés", n >= 2, String(n)); }
  } finally {
    await b.close();
    sql(`delete from tenants where id='${T}'`);
  }
  console.log(ko ? ko + " KO" : "TOUT OK"); process.exit(ko ? 1 : 0);
})();
