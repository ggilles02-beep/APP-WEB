// Alertes de l'accueil (fiche caisse > Journée > Alertes) : caisses ouvertes d'un jour précédent, annonces non validées, demandes de transfert, inventaires en cours.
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
  const sauve = sql(`select coalesce(settings#>'{caisses,0,prefs,reglages}','{}') from tenants where id='${tenant}'`);
  const maj = (j) => sql(`update tenants set settings = jsonb_set(settings,'{caisses,0,prefs,reglages}', coalesce(settings#>'{caisses,0,prefs,reglages}','{}'::jsonb) || '${j}'::jsonb) where id='${tenant}'`);
  const texte = async () => { await p.goto(base + "/app"); await p.waitForTimeout(1200); return p.locator("body").innerText(); };
  const num = Number(sql(`select coalesce(max(number),0)+1 from annonces where tenant_id='${tenant}'`));
  const numT = Number(sql(`select coalesce(max(number),0)+1 from transferts where tenant_id='${tenant}'`));
  let aid = "", tid = "", did = "";
  try {
    for (let i = 0; i < 3; i++) { await p.goto(base + "/app/journee/ouverture"); const bt = await p.$("button:has-text('Ouvrir la journée')"); if (!bt) break; await bt.click(); await p.waitForTimeout(1500); }
    aid = sql(`insert into annonces (tenant_id, number, supplier, status) values ('${tenant}', ${num}, 'Fournisseur test alerte', 'annoncee') returning id`).split("\n")[0];
    tid = sql(`insert into transferts (tenant_id, number, depot_from, depot_to, status, lines) values ('${tenant}', ${numT}, 'D01', 'D02', 'demande', '[]'::jsonb) returning id`).split("\n")[0];
    did = sql(`insert into days (tenant_id, caisse_code, caisse_label, work_date, opened_by) values ('${tenant}', '099', 'Caisse test alerte', '2026-12-01', 'test') returning id`).split("\n")[0];
    maj('{"alCaissesOuvertes":true,"alAnnonces":true,"alDemandeTransfert":true,"alInventaire":false}');
    let t = await texte();
    v("annonce non validée signalée", /annonce\(s\) de livraison non validée/.test(t));
    v("demande de transfert signalée", /demande\(s\) de transfert à traiter/.test(t));
    v("caisse ouverte d'un jour précédent signalée", /ouverte\(s\) depuis un jour précédent/.test(t));
    await p.screenshot({ path: CAP + "alertes-accueil-1366.png" });
    await p.setViewportSize({ width: 1920, height: 1080 }); await p.screenshot({ path: CAP + "alertes-accueil-1920.png" });
    maj('{"alCaissesOuvertes":false,"alAnnonces":false,"alDemandeTransfert":false}');
    t = await texte();
    v("alertes décochées : plus rien", !/annonce\(s\) de livraison|demande\(s\) de transfert|depuis un jour précédent/.test(t));
  } finally {
    if (aid) sql(`delete from annonces where id='${aid}'`); if (tid) sql(`delete from transferts where id='${tid}'`); if (did) sql(`delete from days where id='${did}'`);
    sql(`update tenants set settings = jsonb_set(settings,'{caisses,0,prefs,reglages}','${sauve.replace(/'/g, "''")}'::jsonb) where id='${tenant}'`);
  }
  console.log(ko ? `${ko} KO` : "TOUT OK"); await b.close(); process.exit(0);
})();
