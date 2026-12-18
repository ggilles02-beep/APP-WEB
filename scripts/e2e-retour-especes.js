// Retour client remboursé en espèces : sortie du tiroir (opération RR), pas de bon d'avoir, droit d'action. Espace jetable (copie du compte démo).
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const src = sql("select tenant_id from users where email='" + email + "'");
  const T = sql("select gen_random_uuid()"), U = sql("select gen_random_uuid()"), mail = `rret-${Date.now()}@caisse.test`;
  sql(`create temp table t as select * from tenants where id='${src}'; update t set id='${T}', name='Test retour espèces'; insert into tenants select * from t; create temp table u as select * from users where email='${email}'; update u set id='${U}', tenant_id='${T}', email='${mail}'; insert into users select * from u;`);
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  try {
    sql(`insert into days (tenant_id, caisse_code, caisse_label, work_date, status, opened_by) values ('${T}','001','Comptoir','2026-12-18','open','test')`);
    const id = sql("select gen_random_uuid()");
    sql(`insert into sales (id, tenant_id, number, total_cents, vat_cents, hash, created_at) values ('${id}','${T}',1,4500,750,'h1',now()); insert into sale_lines (sale_id,label,quantity,unit_price_cents,vat_rate,total_cents) values ('${id}','Article test',3,1500,2000,4500); insert into payments (sale_id,method,amount_cents) values ('${id}','especes',4500)`);
    const login = async () => { await p.goto(base + "/connexion"); await p.fill("#email", mail); await p.fill("#password", mdp); await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500); };
    await login();
    const retourner = async (mode, qty) => {
      await p.goto(base + "/app/caisse/retour?ticket=1"); await p.waitForTimeout(1200);
      await p.fill("input[name^=qty_]", String(qty));
      if (mode) await p.selectOption("select[name=remboursement]", mode);
      await p.click("button:has-text('Enregistrer le retour')"); await p.waitForTimeout(1800);
      return await p.locator("body").innerText();
    };
    let t = await retourner("especes", 1);
    v("remboursement espèces confirmé", /1[\s]?500,00|15,00 € remboursés en espèces/.test(t) || /remboursés en espèces/.test(t), t.match(/Retour RC[^\n]*/)?.[0]);
    v("opération RR sortie espèces 1500", sql(`select sens||':'||reglement||':'||amount_cents from operations_caisse where tenant_id='${T}' and operation='RR'`) === "sortie:especes:1500");
    v("aucun bon d'avoir créé", sql(`select count(*) from bons where tenant_id='${T}'`) === "0");
    v("retour noté en espèces", sql(`select remboursement||':'||coalesce(bon_code,'-') from retours_clients where tenant_id='${T}'`) === "especes:-");
    t = await retourner("bon", 1);
    v("remboursement par bon toujours possible", /bon d'avoir AV/.test(t), t.match(/Retour RC[^\n]*/)?.[0]);
    v("un bon créé, une seule opération RR", sql(`select count(*) from bons where tenant_id='${T}'`) === "1" && sql(`select count(*) from operations_caisse where tenant_id='${T}' and operation='RR'`) === "1");
    // vendeur sans le droit : l'option n'existe pas et le serveur refuse
    sql(`update users set role='vendeur' where id='${U}'`);
    await p.context().clearCookies(); await login();
    await p.goto(base + "/app/caisse/retour?ticket=1"); await p.waitForTimeout(1200);
    const opts = await p.locator("select[name=remboursement] option").allInnerTexts().catch(() => []);
    v("vendeur : pas d'option Espèces", opts.length > 0 && !opts.some((o) => /Esp/.test(o)), opts.join("|"));
    // journée fermée : refus
    sql(`update users set role='gerant' where id='${U}'; update days set status='closed' where tenant_id='${T}'`);
    await p.context().clearCookies(); await login();
    await p.goto(base + "/app/caisse/retour?ticket=1"); await p.waitForTimeout(1200);
    t = await retourner("especes", 1).catch(() => "");
    v("journée fermée : refus", /journée n'est pas ouverte/.test(t), t.match(/journée[^\n]*/)?.[0]);
  } finally {
    await b.close();
    sql(`delete from tenants where id='${T}'`);
  }
  console.log(ko ? ko + " KO" : "TOUT OK"); process.exit(ko ? 1 : 0);
})();
