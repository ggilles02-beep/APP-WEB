"use client";
import { useEffect, useState } from "react";
import type { ConfSauvegarde, Dest } from "@/lib/sauvegarde";
import { testerDestination } from "./actions";
import { dossierPoste, ecrireSurPoste, posteCompatible, choisirDossierPoste } from "@/lib/sauvegarde-poste";

export function SauvegardesForm({ action, conf, serveur, chiffre }: { action: (f: FormData) => Promise<void>; conf: ConfSauvegarde; chiffre: boolean; serveur: { disponible: boolean; libre: boolean; chemin: string } }) {
  const [freq, setFreq] = useState(conf.frequence);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [dossier, setDossier] = useState<string | null>(null);
  const [compat, setCompat] = useState(true);
  const [mdp, setMdp] = useState("");
  useEffect(() => { setCompat(posteCompatible()); dossierPoste().then((d) => setDossier(d?.name ?? null)); }, []);
  const test = async (d: Dest) => { setMsg({ ok: true, text: "Test en cours…" }); const r = await testerDestination(d); setMsg({ ok: r.ok, text: r.message }); };
  const btnTest = (d: Dest) => <button type="button" className="btn btn-sm" onClick={() => test(d)}>Tester</button>;

  return (
    <form action={action} className="sv-form">
      <fieldset className="sv-bloc">
        <legend>Programmation</legend>
        <label className="chk"><input type="checkbox" name="auto" defaultChecked={conf.auto} /><span>Sauvegarde automatique</span></label>
        <div className="field"><label htmlFor="sv-frequence">Fréquence</label>
          <select id="sv-frequence" name="frequence" value={freq} onChange={(e) => setFreq(e.target.value as typeof freq)}>
            <option value="6h">Toutes les 6 h</option><option value="12h">Toutes les 12 h</option><option value="jour">Chaque jour</option><option value="semaine">Chaque semaine</option>
          </select></div>
        {freq === "semaine" && <div className="field"><label htmlFor="sv-jour">Jour</label><select id="sv-jour" name="jour" defaultValue={conf.jour}>{["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"].map((j, i) => <option key={j} value={i + 1}>{j}</option>)}</select></div>}
        <div className="field"><label htmlFor="sv-heure">{freq === "6h" || freq === "12h" ? "À partir de" : "Heure"}</label><input id="sv-heure" name="heure" type="time" defaultValue={conf.heure} /></div>
        <div className="field"><label htmlFor="sv-conserver">Copies conservées</label><input id="sv-conserver" name="conserver" type="number" min={1} max={365} defaultValue={conf.conserver} /></div>
      </fieldset>

      <fieldset className="sv-bloc">
        <legend>Destinations</legend>
        <div className="sv-dest-ligne">
          <label className="chk"><input type="checkbox" name="serveur_actif" defaultChecked={conf.serveur.actif && serveur.disponible} disabled={!serveur.disponible} /><span>Dossier du serveur</span></label>
          {serveur.disponible ? (serveur.libre
            ? <input name="serveur_dossier" defaultValue={conf.serveur.dossier} placeholder={serveur.chemin} aria-label="Dossier (disque externe possible)" className="sv-large" />
            : <span className="muted sv-chemin" title={serveur.chemin}>{serveur.chemin}</span>)
            : <span className="muted">Indisponible sur cet hébergement : choisis un cloud ou ce poste.</span>}
          {serveur.disponible && btnTest("serveur")}
        </div>

        <div className="sv-dest-ligne">
          <label className="chk"><input type="checkbox" name="poste_actif" defaultChecked={conf.poste.actif} /><span>Ce poste / disque externe</span></label>
          {!chiffre && <span className="muted" title="La sauvegarde automatique sur le poste n'écrit que des fichiers chiffrés">auto : chiffrement requis</span>}
          <button type="button" className="btn btn-sm" disabled={!compat} onClick={async () => { try { const d = await choisirDossierPoste(); setDossier(d.name); setMsg({ ok: true, text: `Dossier choisi : ${d.name}` }); } catch (e) { if ((e as Error).name !== "AbortError") setMsg({ ok: false, text: (e as Error).message }); } }}>Choisir le dossier</button>
          <span className="muted">{!compat ? "Navigateur non compatible : Chrome ou Edge sur ordinateur." : dossier ? `Dossier : ${dossier}` : "Aucun dossier choisi sur ce poste"}</span>
          {dossier && !chiffre && <input type="password" value={mdp} onChange={(e) => setMdp(e.target.value)} placeholder="Ton mot de passe" aria-label="Ton mot de passe pour écrire sur ce poste" autoComplete="current-password" />}
          {dossier && <button type="button" className="btn btn-sm" onClick={async () => { setMsg({ ok: true, text: "Sauvegarde en cours…" }); try { const n = await ecrireSurPoste(conf.conserver, false, chiffre ? "" : mdp); setMsg({ ok: true, text: `Sauvegarde écrite dans ${dossier} : ${n}` }); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } }}>Sauvegarder sur ce dossier</button>}
        </div>

        <div className="sv-dest-ligne sv-cloud">
          <label className="chk"><input type="checkbox" name="s3_actif" defaultChecked={conf.s3.actif} /><span>Cloud S3</span></label>
          <input name="s3_endpoint" defaultValue={conf.s3.endpoint} placeholder="https://s3.fr-par.scw.cloud" aria-label="Adresse du service S3" className="sv-large" />
          <input name="s3_region" defaultValue={conf.s3.region} placeholder="Région" aria-label="Région" />
          <input name="s3_bucket" defaultValue={conf.s3.bucket} placeholder="Bucket" aria-label="Bucket" />
          <input name="s3_dossier" defaultValue={conf.s3.dossier} placeholder="Dossier" aria-label="Dossier dans le bucket" />
          <input name="s3_cle" defaultValue={conf.s3.cle} placeholder="Clé d'accès" aria-label="Clé d'accès" autoComplete="off" />
          <input name="s3_secret" type="password" placeholder={conf.s3.secret ? "Clé secrète enregistrée" : "Clé secrète"} aria-label="Clé secrète" autoComplete="new-password" />
          {btnTest("s3")}
        </div>

        <div className="sv-dest-ligne sv-cloud">
          <label className="chk"><input type="checkbox" name="webdav_actif" defaultChecked={conf.webdav.actif} /><span>WebDAV</span></label>
          <input name="webdav_url" defaultValue={conf.webdav.url} placeholder="https://cloud.exemple.fr/remote.php/dav/files/moi/Sauvegardes/" aria-label="Adresse WebDAV du dossier" className="sv-large" />
          <input name="webdav_utilisateur" defaultValue={conf.webdav.utilisateur} placeholder="Utilisateur" aria-label="Utilisateur" autoComplete="off" />
          <input name="webdav_mdp" type="password" placeholder={conf.webdav.motDePasse ? "Mot de passe enregistré" : "Mot de passe"} aria-label="Mot de passe" autoComplete="new-password" />
          {btnTest("webdav")}
        </div>
        <div className="sv-dest-ligne muted sv-avenir">Google Drive, Dropbox, OneDrive · à venir</div>
      </fieldset>
      <div className="sv-pied">
        <button className="btn btn-primary btn-sm" id="sv-enregistrer">Enregistrer</button>
        {msg && <span className={msg.ok ? "ok" : "error"} role="status">{msg.text}</span>}
      </div>
    </form>
  );
}
