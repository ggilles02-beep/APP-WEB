// Révisions de devis : modification d'un devis envoyé (révision A, à renvoyer, journal), A4 « Révision A », accepté non modifiable + Nouvelle version (remplacé), réactivation d'un devis expiré. Compte de test.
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
  sql(`delete from pieces_vente where tenant_id='${tenant}' and nature='devis' and customer_name='Client Test Révision'`);
  const cli = sql(`insert into tiers (tenant_id, type, name, code) values ('${tenant}','client','Client Test Révision','CTR2') returning id`).split("\n")[0];
  const prod = sql(`select id from products where tenant_id='${tenant}' and name='Article auto' and parent_id is null limit 1`);
  const ligne = JSON.stringify([{ productId: prod, name: "Article auto", sku: null, qty: 1, priceCents: 417, vatRate: 2000, remisePct: 0, done: 0 }]).replace(/'/g, "''");
  const mk = (statut, due) => { const n = +sql(`select coalesce(max(number),0)+1 from pieces_vente where tenant_id='${tenant}' and nature='devis'`); return sql(`insert into pieces_vente (tenant_id, nature, number, status, customer_id, customer_name, date, due_date, lines, total_ht_cents, total_tva_cents, total_ttc_cents, created_by, infos) values ('${tenant}','devis',${n},'${statut}','${cli}','Client Test Révision',to_char(now(),'YYYY-MM-DD'),${due},'${ligne}'::jsonb,417,83,500,'Démo','{"origine":"caisse","caisse":"Comptoir"}') returning id`).split("\n")[0]; };
  // 1. Devis envoyé modifié
  const d1 = mk("envoye", "to_char(now()+interval '30 days','YYYY-MM-DD')");
  await p.goto(base + `/app/negoce/fiche?id=${d1}`); await p.waitForTimeout(1500);
  await p.locator('input[name="line_price"]').first().fill("5"); await p.locator('input[name="line_price"]').first().blur();
  await p.click("button:has-text('Enregistrer')"); await p.waitForTimeout(2500);
  const r = sql(`select status||'|'||coalesce(infos->>'revision','')||'|'||coalesce(infos->>'origine','')||'|'||coalesce(infos->>'caisse','') from pieces_vente where id='${d1}'`);
  v("devis envoyé modifié : révision 1, à renvoyer, origine et caisse conservées", r === "a_renvoyer|1|caisse|Comptoir", r);
  v("journal : modifié par, révision A, avant/après", +sql(`select count(*) from events where tenant_id='${tenant}' and type='devis' and message like '%modifié par%révision A%' and message like '%→%'`) >= 1);
  await p.goto(base + `/app/negoce/imprimer?id=${d1}`); await p.waitForTimeout(1500);
  const a4 = await p.locator("body").innerText();
  v("A4 : numéro avec révision et mention « Révision A »", /D\d{5}-A/.test(a4) && /Révision A/.test(a4));
  await p.screenshot({ path: CAP + "devis-revision-a4-1366.png" });
  await p.goto(base + `/app/negoce/fiche?id=${d1}`); await p.waitForTimeout(1200);
  await p.click("button:has-text('Marquer comme renvoyé')"); await p.waitForTimeout(2000);
  v("renvoyé : statut Envoyé", sql(`select status from pieces_vente where id='${d1}'`) === "envoye");
  // 2. Devis accepté : verrouillé, nouvelle version
  const d2 = mk("accepte", "to_char(now()+interval '30 days','YYYY-MM-DD')");
  await p.goto(base + `/app/negoce/fiche?id=${d2}`); await p.waitForTimeout(1500);
  v("devis accepté : plus de bouton Enregistrer (non modifiable)", (await p.locator("button:has-text('Enregistrer')").count()) === 0);
  v("devis accepté : bouton Nouvelle version", (await p.locator("button:has-text('Nouvelle version')").count()) === 1);
  await p.goto(base + `/app/ventes/devis`); await p.waitForTimeout(1500);
  await p.screenshot({ path: CAP + "devis-versions-liste-1366.png" });
  await p.setViewportSize({ width: 1920, height: 1080 }); await p.waitForTimeout(500); await p.screenshot({ path: CAP + "devis-versions-liste-1920.png" });
  await p.setViewportSize({ width: 1366, height: 768 });
  await p.goto(base + `/app/ventes/devis/version?id=${d2}`); await p.waitForTimeout(1000);
  await p.screenshot({ path: CAP + "devis-nouvelle-version-1366.png" });
  await p.click("button:has-text('Créer la nouvelle version')"); await p.waitForTimeout(3000);
  v("ancien devis marqué Remplacé", sql(`select status from pieces_vente where id='${d2}'`) === "remplace");
  const nv = sql(`select infos->>'revision'||'|'||(infos->>'versionDe' is not null)||'|'||status from pieces_vente where tenant_id='${tenant}' and nature='devis' and source_ids ? '${d2}'`);
  v("nouvelle version : révision 1, liée à l'ancien, modifiable (brouillon)", nv === "1|true|brouillon", nv);
  // 3. Devis expiré réactivé par la modification de la validité
  const d3 = mk("envoye", "to_char(now()-interval '10 days','YYYY-MM-DD')");
  await p.goto(base + `/app/negoce/fiche?id=${d3}`); await p.waitForTimeout(1500);
  await p.locator('input[name="dueDate"]').fill(new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10));
  await p.click("button:has-text('Enregistrer')"); await p.waitForTimeout(2500);
  v("expiré réactivé : journalisé", +sql(`select count(*) from events where tenant_id='${tenant}' and type='devis' and message like '%expiré réactivé%'`) >= 1);
  console.log(ko ? `${ko} KO` : "TOUT OK"); await b.close(); process.exit(0);
})();
