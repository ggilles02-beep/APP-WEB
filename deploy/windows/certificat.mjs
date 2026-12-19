// Certificat du serveur Rivtek Gestion (rôle « serveur ») : liaison chiffrée (https) avec les postes de caisse.
// Créé une fois, à la première ouverture du serveur, sans manipulation : clé RSA 2048 et certificat auto-signé
// valable 20 ans. Les caisses ne font pas confiance à une autorité : elles retiennent l'empreinte de CE certificat
// lors de l'appairage (code affiché sur le serveur), puis refusent tout autre certificat.
//   node certificat.mjs <dossier>   écrit <dossier>/cle.pem et <dossier>/certificat.pem s'ils n'existent pas
import forge from "node-forge";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dossier = process.argv[2];
if (!dossier) { console.error("usage : certificat.mjs <dossier>"); process.exit(2); }
const fCle = path.join(dossier, "cle.pem");
const fCert = path.join(dossier, "certificat.pem");
if (fs.existsSync(fCle) && fs.existsSync(fCert)) { console.log("Certificat déjà présent."); process.exit(0); }
fs.mkdirSync(dossier, { recursive: true });

const cles = forge.pki.rsa.generateKeyPair({ bits: 2048, e: 0x10001 });
const cert = forge.pki.createCertificate();
cert.publicKey = cles.publicKey;
cert.serialNumber = "01" + forge.util.bytesToHex(forge.random.getBytesSync(15));
cert.validity.notBefore = new Date(Date.now() - 24 * 3600 * 1000);
cert.validity.notAfter = new Date(Date.now() + 20 * 365 * 24 * 3600 * 1000);
const nom = [{ name: "commonName", value: `Rivtek Gestion - ${os.hostname()}` }, { name: "organizationName", value: "Rivtek Gestion" }];
cert.setSubject(nom);
cert.setIssuer(nom);
// Noms et adresses du serveur à la création (indicatif : les caisses vérifient l'empreinte, pas le nom).
const ips = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === "IPv4").map((i) => ({ type: 7, ip: i.address }));
cert.setExtensions([
  { name: "basicConstraints", cA: false },
  { name: "keyUsage", digitalSignature: true, keyEncipherment: true },
  { name: "extKeyUsage", serverAuth: true },
  { name: "subjectAltName", altNames: [{ type: 2, value: os.hostname() }, { type: 2, value: "localhost" }, ...ips] },
]);
cert.sign(cles.privateKey, forge.md.sha256.create());
fs.writeFileSync(fCle, forge.pki.privateKeyToPem(cles.privateKey), { mode: 0o600 });
fs.writeFileSync(fCert, forge.pki.certificateToPem(cert));
console.log("Certificat du serveur créé.");
