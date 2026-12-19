import { dupliquerParties } from "../src/lib/dupliquer-caisse";
const src: any = { code: "A", prefs: { reglages: { seuil1: 20, ligneMaxPct: 1, attenteActive: false, ouvfer: 5 }, ownLayout: true }, options: { remise: { ligneMaxPct: 7 }, retours: { mode: "libre", delaiJours: 3 }, gestion: { stockNegatif: "bloquer" }, complements: { afficherStock: false }, journees: { ouverture: "automatique" } }, fund: { amountCents: 500 } };
const cible: any = { code: "B", prefs: { reglages: { seuil1: 100, attenteActive: true }, ownLayout: false }, options: {} };
dupliquerParties(src, cible, ["remise", "retours", "complements"]);
const ok1 = cible.options.remise.ligneMaxPct === 7 && cible.options.retours.mode === "libre" && cible.options.gestion.stockNegatif === "bloquer" && cible.prefs.reglages.seuil1 === 20 && cible.prefs.reglages.attenteActive === true && !cible.options.journees;
console.log(ok1 ? "ok gestion (anciennes clés comprises)" : "KO gestion", JSON.stringify(cible));
dupliquerParties(src, cible, ["journees"]);
console.log(cible.fund?.amountCents === 500 && cible.options.journees.ouverture === "automatique" ? "ok journée" : "KO journée");
