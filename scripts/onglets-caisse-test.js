// Vérifie que chaque onglet de la fiche caisse affiche bien ses blocs (garde-fou contre un onglet vidé par erreur).
// Usage : NODE_PATH="$(npm root -g):$PWD/node_modules" node scripts/onglets-caisse-test.js <email> <mot de passe> [url]
const { chromium } = require("playwright");
const [email, mdp, base = "http://localhost:3000"] = process.argv.slice(2);
const ATTENDU = {
  generalites: [],
  preferences: ["Impression", "Tiroir-caisse", "Gestion des vendeurs", "Modes de paiement", "Condition d'exécution", "Vente à livrer", "Ticket en attente"],
  ecran: [],
  gestion: ["Stock et ventes", "Accès", "Retours", "Gestion des remises", "Motifs de démarque", "Gestion des remises", "Plafonds de la caisse", "% maximum autorisés"],
  journee: ["Ouverture", "Fin de journée", "Fonds de caisse", "Alertes", "Contrôle caisse"],
  ticket: ["Ticket de caisse", "Facture", "Options de présentation", "Langue d'impression", "Message du jour"],
  miseenforme: ["Afficheur", "Logo", "En-tête et pied", "Informations sur la ligne"],
  impression: ["Modèles des clôtures", "Liste des règlements", "Modèles des statistiques", "Modèles des bons"],
  peripheriques: [],
};
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1366, height: 768 } });
  await p.goto(base + "/connexion");
  await p.fill("#email", email); await p.fill("#password", mdp);
  await p.click("button:has-text('Se connecter')"); await p.waitForTimeout(2500);
  await p.goto(base + "/app/parametres/caisses"); await p.waitForTimeout(1000);
  const href = await p.locator('a[href*="caisses/fiche?code="]').first().getAttribute("href");
  const code = new URL(href, base).searchParams.get("code");
  let ko = 0;
  for (const [onglet, titres] of Object.entries(ATTENDU)) {
    await p.goto(`${base}/app/parametres/caisses/fiche?code=${code}&onglet=${onglet}`); await p.waitForTimeout(700);
    const corps = (await p.locator("form.tab-body, .tab-body").first().innerText()).toLowerCase();
    const manque = titres.filter((t) => !corps.includes(t.toLowerCase()));
    const vide = corps.replace(/\s+/g, " ").trim().length < 40;
    if (manque.length || vide) { ko++; console.log("KO", onglet, vide ? "(vide)" : "", manque.join(" | ")); } else console.log("ok", onglet);
  }
  console.log(ko ? `${ko} onglet(s) en défaut` : "tous les onglets affichent leurs blocs");
  await b.close(); process.exit(ko ? 1 : 0);
})();
