// Clé de signature des archives fiscales (Ed25519).
//   node scripts/archive-cle.js generer   → affiche la clé privée (à mettre dans ARCHIVE_SIGNING_KEY, jamais dans le dépôt) et la clé publique (à conserver et à remettre à l'organisme)
//   node scripts/archive-cle.js verifier fichier.json → vérifie le SHA-256 et la signature d'une archive téléchargée
const crypto = require("crypto");
const fs = require("fs");
const [cmd, fichier] = process.argv.slice(2);
if (cmd === "generer") {
  const { privateKey, publicKey } = crypto.generateKeyPairSync("ed25519");
  const priv = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  console.log("=== CLÉ PRIVÉE (variable ARCHIVE_SIGNING_KEY ; remplacer les retours à la ligne par \\n) ===\n" + priv);
  console.log("=== CLÉ PUBLIQUE (à conserver, à remettre à l'organisme) ===\n" + publicKey.export({ type: "spki", format: "pem" }).toString());
} else if (cmd === "verifier" && fichier) {
  const a = JSON.parse(fs.readFileSync(fichier, "utf8"));
  const { manifeste, ...corps } = a;
  const sha = crypto.createHash("sha256").update(JSON.stringify(corps)).digest("hex");
  console.log(sha === manifeste.sha256 ? "ok   contenu conforme au SHA-256 du manifeste" : "KO   contenu modifié depuis la génération");
  if (!manifeste.signature) { console.log("non signée"); process.exit(sha === manifeste.sha256 ? 0 : 1); }
  const ok = crypto.verify(null, Buffer.from(manifeste.sha256), crypto.createPublicKey(manifeste.clePublique), Buffer.from(manifeste.signature, "base64"));
  console.log(ok ? "ok   signature valide" : "KO   signature invalide");
  process.exit(ok && sha === manifeste.sha256 ? 0 : 1);
} else { console.log("usage : generer | verifier fichier.json"); process.exit(2); }
