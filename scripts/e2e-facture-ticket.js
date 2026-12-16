// Ticket imprimé en facture A4 : même numéro, client demandé s'il manque, duplicata journalisé, ticket inchangé. Compte de test.
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execSync(`PGPASSWORD=caisse psql -h localhost -U caisse caisse -At -c "${q}"`).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1366, height: 768 } });
  await p.goto(base + "/connexion"); await p.fill("#email", email); await p.fill("#password", mdp);
  await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
  const tenant = sql("select tenant_id from users where email='" + email + "'");
  const s = sql(`select id||'|'||number||'|'||coalesce(caisse,'')||'|'||coalesce(caisse_number::text,'') from sales s where tenant_id='${tenant}' and customer_id is null and cancels_sale_id is null and not exists (select 1 from sales c where c.cancels_sale_id=s.id) order by created_at desc limit 1`).split("|");
  const [id, num, caisse, cn] = s; const ref = caisse && cn ? `${caisse}-${cn.padStart(6, "0")}` : num;
  sql(`delete from events where tenant_id='${tenant}' and type='facture' and message like 'Facture A4 · ticket ${ref} · %'`);
  const nbVentes = sql(`select count(*) from sales where tenant_id='${tenant}'`);
  const avant = sql(`select hash||total_cents||extra::text from sales where id='${id}'`);
  await p.goto(`${base}/app/ticket/${id}/facture`); await p.waitForTimeout(800);
  v("sans client : formulaire des coordonnées", (await p.locator("#f-nom").count()) === 1);
  await p.screenshot({ path: "/mnt/project-files/caisse-web/captures/facture-ticket-client-1366.png" });
  await p.fill("#f-nom", "Société Test Facture"); await p.fill("#f-a1", "12 rue des Essais"); await p.fill("#f-zip", "97100"); await p.fill("#f-city", "Basse-Terre"); await p.fill("#f-tva", "FR12345678901");
  await p.click("button:has-text('Voir la facture A4')"); await p.waitForTimeout(2000);
  const t1 = await p.locator("body").innerText();
  v("titre « Facture » + n° du ticket", t1.includes("Facture") && t1.includes(ref), ref);
  v("client et adresse sur la facture", t1.includes("Société Test Facture") && t1.includes("12 rue des Essais") && t1.includes("FR12345678901"));
  v("TVA par taux et total TTC présents", /TVA/.test(t1) && /TTC/i.test(t1));
  v("1re impression : pas de duplicata", !/DUPLICATA/.test(t1));
  await p.screenshot({ path: "/mnt/project-files/caisse-web/captures/facture-ticket-1366.png" });
  await p.pdf({ path: "/mnt/project-files/caisse-web/captures/facture-ticket-a4.pdf", format: "A4", printBackground: true });
  await p.setViewportSize({ width: 1920, height: 1080 }); await p.reload(); await p.waitForTimeout(1500);
  const t2 = await p.locator("body").innerText();
  v("réimpression marquée DUPLICATA", /DUPLICATA/.test(t2));
  await p.screenshot({ path: "/mnt/project-files/caisse-web/captures/facture-ticket-1920.png" });
  v("impressions journalisées", +sql(`select count(*) from events where tenant_id='${tenant}' and type='facture' and message like 'Facture A4 · ticket ${ref} · impression n° %'`) >= 2);
  v("ticket d'origine inchangé", sql(`select hash||total_cents||extra::text from sales where id='${id}'`) === avant);
  v("aucune vente créée", sql(`select count(*) from sales where tenant_id='${tenant}'`) === nbVentes);
  await p.goto(`${base}/app/ticket/${id}`); await p.waitForTimeout(600);
  v("bouton « Facture A4 » sur le ticket", (await p.locator("a:has-text('Facture A4')").count()) === 1);
  // ticket annulé refusé
  const an = sql(`select cancels_sale_id from sales where tenant_id='${tenant}' and cancels_sale_id is not null limit 1`);
  if (an) { await p.goto(`${base}/app/ticket/${an}/facture`); await p.waitForTimeout(600); v("ticket annulé refusé", /annulé/.test(await p.locator("body").innerText())); }
  sql(`delete from tiers where tenant_id='${tenant}' and name='Société Test Facture'`);
  console.log(ko ? ko + " KO" : "tout est bon"); await b.close(); process.exit(ko ? 1 : 0);
})();
