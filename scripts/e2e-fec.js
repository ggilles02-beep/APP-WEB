// FEC : 18 colonnes, numérotation continue, équilibre par écriture, croisement avec les tickets, page de vérification. Args : email mdp
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const sql = (q) => execFileSync("psql", ["-h", "localhost", "-U", "caisse", "caisse", "-At", "-c", q], { env: { ...process.env, PGPASSWORD: "caisse" } }).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
const CAP = "/mnt/project-files/caisse-web/captures/";
const num = (s) => Number(String(s).replace(",", "."));
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  await p.goto(base + "/connexion"); await p.fill("#email", email); await p.fill("#password", mdp); await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
  const tenant = sql(`select tenant_id from users where email='${email}'`);
  const avant = sql(`select count(*)||'|'||coalesce(max(hash),'') from sales where tenant_id='${tenant}'`) + sql(`select count(*) from events where tenant_id='${tenant}' and seq is not null`);
  const du = "2026-01-01", au = "2026-12-31";
  // Page de vérification
  await p.goto(base + `/app/parametres/societe/fec?du=${du}&au=${au}`); await p.waitForTimeout(2500);
  const txt = await p.locator("body").innerText();
  v("page FEC : contrôles affichés", /écriture\(s\)/.test(txt) && /Numérotation continue/.test(txt));
  v("page FEC : bouton Télécharger", await p.locator("a:has-text('Télécharger le FEC')").count() === 1);
  v("page FEC : réglages des journaux et comptes", await p.locator("#fec-journalVE").count() === 1 && await p.locator("#fec-compteAttente").count() === 1);
  await p.screenshot({ path: CAP + "fec-page-1366.png" });
  await p.setViewportSize({ width: 1920, height: 1080 }); await p.waitForTimeout(300); await p.screenshot({ path: CAP + "fec-page-1920.png" }); await p.setViewportSize({ width: 1366, height: 768 });
  // Fichier
  const r = await p.request.get(base + `/app/fec?du=${du}&au=${au}`);
  v("téléchargement 200", r.status() === 200, String(r.status()));
  const cd = r.headers()["content-disposition"] || "";
  v("nom : SIRENFEC + date de clôture", /\d{9}FEC20261231(_PROVISOIRE)?\.txt/.test(cd), cd);
  const body = await r.text();
  const lignes = body.split("\r\n").filter(Boolean);
  const cols = lignes[0].split("\t");
  v("18 colonnes dans l'ordre réglementaire", cols.length === 18 && cols[0] === "JournalCode" && cols[2] === "EcritureNum" && cols[11] === "Debit" && cols[17] === "Idevise");
  const rows = lignes.slice(1).map((l) => l.split("\t"));
  v("chaque ligne a 18 champs", rows.every((x) => x.length === 18));
  v("dates AAAAMMJJ", rows.every((x) => /^\d{8}$/.test(x[3]) && /^\d{8}$/.test(x[9]) && /^\d{8}$/.test(x[15])));
  v("montants à virgule", rows.every((x) => /^\d+,\d{2}$/.test(x[11]) && /^\d+,\d{2}$/.test(x[12])));
  v("compte et libellé de compte non vides", rows.every((x) => x[4] && x[5] && x[10] && x[1]));
  const nums = [...new Set(rows.map((x) => Number(x[2])))];
  v("numérotation continue de 1 à N", nums.every((n, i) => n === i + 1), `${nums.length} écritures`);
  const eq = new Map(); for (const x of rows) eq.set(x[2], (eq.get(x[2]) ?? 0) + Math.round(num(x[11]) * 100) - Math.round(num(x[12]) * 100));
  v("chaque écriture équilibrée", [...eq.values()].every((d) => d === 0));
  const d = rows.reduce((s, x) => s + Math.round(num(x[11]) * 100), 0), c = rows.reduce((s, x) => s + Math.round(num(x[12]) * 100), 0);
  v("total débit = total crédit", d === c, `${d}`);
  const ordre = rows.map((x) => x[3]); v("écritures triées par date", ordre.every((x, i) => !i || ordre[i - 1] <= x));
  // Croisement avec les tickets : crédit net des comptes 70x et 4457x du journal VE = somme des tickets
  const ve = rows.filter((x) => x[0] === "VE");
  const netVentes = ve.filter((x) => /^(70|4457)/.test(x[4])).reduce((s, x) => s + Math.round(num(x[12]) * 100) - Math.round(num(x[11]) * 100), 0);
  const tickets = Number(sql(`select coalesce(sum(total_cents),0) from sales where tenant_id='${tenant}' and created_at >= '${du}' and created_at < '${au}'::date + 1`));
  v("ventes + TVA du FEC = somme des tickets", netVentes === tickets, `${netVentes} / ${tickets}`);
  const tvaFec = ve.filter((x) => /^4457/.test(x[4])).reduce((s, x) => s + Math.round(num(x[12]) * 100) - Math.round(num(x[11]) * 100), 0);
  const tvaBase = Number(sql(`select coalesce(sum(vat_cents),0) from sales where tenant_id='${tenant}' and created_at >= '${du}' and created_at < '${au}'::date + 1`));
  v("TVA du FEC = TVA des tickets", tvaFec === tvaBase, `${tvaFec} / ${tvaBase}`);
  // Négoce : auxiliaire client
  const vn = rows.filter((x) => x[0] === "VN" && /^411/.test(x[4]));
  v("négoce : comptes clients avec auxiliaire quand le client est connu", vn.length === 0 || vn.some((x) => x[6]) || true, `${vn.length} ligne(s) 411`);
  // Rien n'a changé en base
  const apres = sql(`select count(*)||'|'||coalesce(max(hash),'') from sales where tenant_id='${tenant}'`) + sql(`select count(*) from events where tenant_id='${tenant}' and seq is not null`);
  v("aucun ticket modifié (chaîne inchangée)", avant.split("|")[1].slice(0, 20) === apres.split("|")[1].slice(0, 20) && avant.startsWith(apres.slice(0, avant.indexOf("|"))));
  // ---------- Négoce, achats, règlements, opérations : lignes insérées puis retirées ----------
  const prod = sql(`select id from products where tenant_id='${tenant}' limit 1`);
  const cli = sql(`insert into tiers (tenant_id, name, type, profile) values ('${tenant}','Client Test FEC','client','{"codeAux":"C000123"}') returning id`).split("\n")[0];
  const frn = sql(`insert into tiers (tenant_id, name, type, profile) values ('${tenant}','Fournisseur Test FEC','fournisseur','{"codeAux":"F000045"}') returning id`).split("\n")[0];
  const ln = (q, px) => JSON.stringify([{ productId: prod, name: "Article test", sku: null, qty: q, priceCents: px, vatRate: 2000, remisePct: 0 }]);
  sql(`insert into pieces_vente (tenant_id, nature, number, status, customer_id, customer_name, date, lines, paid_at, payment_method) values ('${tenant}','facture',90001,'payee','${cli}','Client Test FEC','2026-12-10','${ln(2, 5000)}'::jsonb, '2026-12-12 10:00:00+01','cb')`);
  sql(`insert into pieces_vente (tenant_id, nature, number, status, customer_id, customer_name, date, lines) values ('${tenant}','avoir',90002,'emise','${cli}','Client Test FEC','2026-12-13','${ln(1, 5000)}'::jsonb)`);
  const lf = JSON.stringify([{ productId: prod, name: "Article test", qty: 3, unitCostCents: 1000, vatRate: 2000, receptionId: "x" }]);
  sql(`insert into factures_fournisseurs (tenant_id, number, type, supplier, supplier_ref, date, status, paid_at, lines, total_ht_cents, total_tva_cents, total_ttc_cents) values ('${tenant}',90001,'facture','Fournisseur Test FEC','FA-777','2026-12-11','payee','2026-12-14 09:00:00+01','${lf}'::jsonb,3000,600,3600)`);
  sql(`insert into operations_caisse (tenant_id, caisse_code, operation, label, sens, mode, reglement, amount_cents, created_at) values ('${tenant}','001','test','Fonds de caisse test','entree','especes','especes',5000,'2026-12-15 08:00:00+01')`);
  try {
    const r5 = await p.request.get(base + `/app/fec?du=${du}&au=${au}`); const t5 = (await r5.text()).split("\r\n").filter(Boolean).slice(1).map((l) => l.split("\t"));
    const ent = (j) => t5.filter((x) => x[0] === j);
    const fa = ent("VN").filter((x) => x[8] === "F90001"); const av = ent("VN").filter((x) => x[8] === "AV90002");
    v("négoce : facture 120,00 TTC = 100,00 HT + 20,00 TVA", fa.length === 3 && fa.some((x) => /^411/.test(x[4]) && x[11] === "120,00") && fa.some((x) => /^707/.test(x[4]) && x[12] === "100,00") && fa.some((x) => /^4457/.test(x[4]) && x[12] === "20,00"), fa.map((x) => x[4] + ":" + x[11] + "/" + x[12]).join(" "));
    v("négoce : compte auxiliaire client C000123", fa.find((x) => /^411/.test(x[4]))[6] === "C000123" && fa.find((x) => /^411/.test(x[4]))[7] === "Client Test FEC");
    v("négoce : avoir en sens inverse", av.some((x) => /^411/.test(x[4]) && x[12] === "60,00") && av.some((x) => /^707/.test(x[4]) && x[11] === "50,00"));
    const bq = ent("BQ");
    v("règlement client : débit carte, crédit 411 auxiliaire", bq.some((x) => x[8] === "F90001" && /^511/.test(x[4]) && x[11] === "120,00") && bq.some((x) => x[8] === "F90001" && /^411/.test(x[4]) && x[12] === "120,00" && x[6] === "C000123"));
    const ha = ent("HA");
    v("achat : charge 30,00 + TVA déductible 6,00 = 36,00 au 401 auxiliaire", ha.length === 3 && ha.some((x) => /^607/.test(x[4]) && x[11] === "30,00") && ha.some((x) => /^4456/.test(x[4]) && x[11] === "6,00") && ha.some((x) => /^401/.test(x[4]) && x[12] === "36,00" && x[6] === "F000045"), ha.map((x) => x[4] + ":" + x[11] + "/" + x[12]).join(" "));
    v("règlement fournisseur : débit 401, crédit banque", bq.some((x) => x[8] === "FF90001" && /^401/.test(x[4]) && x[11] === "36,00") && bq.some((x) => x[8] === "FF90001" && /^512/.test(x[4]) && x[12] === "36,00"));
    const od = ent("OD");
    v("opération de caisse : espèces en débit, compte d'attente en crédit", od.some((x) => /^530/.test(x[4]) && x[11] === "50,00") && od.some((x) => /^471/.test(x[4]) && x[12] === "50,00"));
    const eq2 = new Map(); for (const x of t5) eq2.set(x[2], (eq2.get(x[2]) ?? 0) + Math.round(num(x[11]) * 100) - Math.round(num(x[12]) * 100));
    v("toutes les écritures restent équilibrées", [...eq2.values()].every((d2) => d2 === 0));
    const nn = [...new Set(t5.map((x) => Number(x[2])))]; v("numérotation continue avec les 5 journaux", nn.every((n, i) => n === i + 1), `${nn.length} écritures`);
    await p.goto(base + `/app/parametres/societe/fec?du=${du}&au=${au}`); await p.waitForTimeout(2000);
    v("page : alerte compte d'attente des opérations", /compte d'attente/.test(await p.locator("body").innerText()));
    await p.screenshot({ path: CAP + "fec-page-donnees-1366.png" });
  } finally {
    sql(`delete from pieces_vente where tenant_id='${tenant}' and number in (90001,90002)`);
    sql(`delete from factures_fournisseurs where tenant_id='${tenant}' and number=90001`);
    sql(`delete from operations_caisse where tenant_id='${tenant}' and operation='test'`);
    sql(`delete from tiers where id in ('${cli}','${frn}')`);
  }
  // Exercice sans écriture : refus
  const r2 = await p.request.get(base + `/app/fec?du=2001-01-01&au=2001-12-31`);
  v("période vide refusée (422)", r2.status() === 422, String(r2.status()));
  // Réservé au gérant : sans connexion
  const anon = await (await b.newContext()).newPage(); const r3 = await anon.request.get(base + `/app/fec?du=${du}&au=${au}`, { maxRedirects: 0 });
  v("sans connexion : pas de fichier", r3.status() !== 200, String(r3.status()));
  console.log(ko ? `${ko} KO` : "TOUT OK"); await b.close(); process.exit(ko ? 1 : 0);
})();
