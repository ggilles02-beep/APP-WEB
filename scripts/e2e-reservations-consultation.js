// Back office : consultation des réservations clients faites en magasin (liste, filtres, fiche, menu). Compte de test.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
const CAP = "/mnt/project-files/caisse-web/captures/";
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  await p.goto(base + "/connexion"); await p.fill("#email", email); await p.fill("#password", mdp);
  await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
  const tenant = sql("select tenant_id from users where email='" + email + "'");
  sql(`delete from reservations_clients where tenant_id='${tenant}' and customer_name like 'Client Test Consult%'`);
  const n0 = +sql(`select coalesce(max(number),0) from reservations_clients where tenant_id='${tenant}'`);
  const lignes = JSON.stringify([{ productId: "00000000-0000-0000-0000-000000000000", name: "Article auto", sku: "AUTO1", quantity: 2, discountCents: 0 }]);
  const ins = (num, nom, statut, arrhes, sort) => sql(`insert into reservations_clients (tenant_id, number, customer_name, lines, total_cents, arrhes_cents, arrhes_reglement, arrhes_sort, retrait_le, status, caisse_code, created_by) values ('${tenant}',${num},'${nom}','${lignes}'::jsonb,1000,${arrhes},'especes',${sort},to_char(now()+interval '5 day','YYYY-MM-DD'),'${statut}','001','Démo') returning id`).split("\n")[0];
  const id1 = ins(n0 + 1, "Client Test Consult A", "active", 300, "null");
  ins(n0 + 2, "Client Test Consult B", "annulee", 200, "'remboursees'");
  try {
    await p.goto(base + "/app/ventes/reservations"); await p.waitForTimeout(1800);
    let t = await p.locator("table").innerText();
    v("liste : réservations du jour visibles", t.includes("Client Test Consult A") && t.includes("Client Test Consult B"));
    v("liste : statuts, arrhes et sort des arrhes", /En cours/.test(t) && /Annulée/.test(t) && /Remboursées/.test(t) && /En attente/.test(t));
    await p.screenshot({ path: CAP + "reservations-consultation-1366.png" });
    v("pas de défilement de page en 1366", await p.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 2));
    await p.setViewportSize({ width: 1920, height: 1080 }); await p.waitForTimeout(500); await p.screenshot({ path: CAP + "reservations-consultation-1920.png" });
    await p.setViewportSize({ width: 1366, height: 768 });
    await p.goto(base + "/app/ventes/reservations?statut=annulee"); await p.waitForTimeout(1500);
    t = await p.locator("table").innerText();
    v("filtre Statut = Annulée", t.includes("Consult B") && !t.includes("Consult A"));
    await p.goto(base + `/app/ventes/reservations/${id1}`); await p.waitForTimeout(1200);
    t = await p.locator("body").innerText();
    v("fiche : client, arrhes, articles en lecture seule", /Client Test Consult A/.test(t) && /Arrhes versées/.test(t) && /Article auto/.test(t) && !/Annuler la réservation|Retirer/.test(t));
    await p.screenshot({ path: CAP + "reservation-fiche-1366.png" });
    await p.goto(base + "/app/ventes/reservations"); await p.waitForTimeout(1200);
    const menu = await p.locator("aside, nav").first().innerText();
    v("menu Gestion > Vente détail : Réservations et Consultation des devis", /Réservations/.test(menu) && /Consultation des devis/.test(menu));
  } finally { sql(`delete from reservations_clients where tenant_id='${tenant}' and customer_name like 'Client Test Consult%'`); }
  console.log(ko ? ko + " KO" : "TOUT OK"); await b.close(); process.exit(ko ? 1 : 0);
})();
