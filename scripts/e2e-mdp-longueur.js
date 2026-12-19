// Mot de passe : 10 caractères minimum à la création d'un utilisateur (contrôle serveur, l'attribut HTML est retiré pour le test).
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const base = process.argv[4] || "http://localhost:3000";
const sql = (q) => execSync(`PGPASSWORD=caisse psql -h localhost -U caisse caisse -At -c "${q}"`).toString().trim();
let ko = 0; const v = (n, ok, d = "") => { if (!ok) ko++; console.log(ok ? "ok" : "KO", n, d); };
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext()).newPage();
  await p.goto(base + "/connexion"); await p.fill("#email", process.argv[2]); await p.fill("#password", process.argv[3]);
  await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
  const mail = "mdp-" + Date.now() + "@caisse.test";
  try {
    for (const [mdp, attendu] of [["123456789", 0], ["1234567890", 1]]) {
      await p.goto(base + "/app/parametres/societe/utilisateur");
      await p.fill("input[name=name]", "Test mdp"); await p.fill("input[name=email]", mail);
      await p.evaluate(() => document.querySelector("input[name=password]").removeAttribute("minlength"));
      await p.fill("input[name=password]", mdp);
      await p.click("form button[type=submit], form button:has-text('Enregistrer'), form button:has-text('Créer')"); await p.waitForTimeout(2000);
      v(`${mdp.length} caractères : ${attendu ? "accepté" : "refusé"}`, sql(`select count(*) from users where email='${mail}'`) === String(attendu));
    }
  } finally { sql(`delete from users where email='${mail}'`); await b.close(); }
  console.log(ko ? ko + " KO" : "TOUT OK"); process.exit(ko ? 1 : 0);
})();
