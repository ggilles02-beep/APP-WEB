"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Archive, CreditCard, FileText, Monitor, Plus, Printer, Scale, ScanBarcode, Tag, Trash2, X, type LucideIcon } from "lucide-react";
import { TYPES_AUTRES, valeurAutre, type PeripheriqueAutre, type TypeAutre } from "@/lib/peripheriques-autres";
import type { Peripheriques } from "@/lib/metiers";
import { CATALOGUE, type ModelePeripherique, type TypeModele } from "@/lib/catalogue-peripheriques";
import { ChoixModele } from "./ChoixModele";
import { appareilAssocie, associer, envoyer, liaisonDirecte, navigateurCompatible, testLines, ticketBytes, tiroirBytes } from "@/lib/escpos";

const Later = () => <span className="badge-later">à venir</span>;

type Cle = "imprimante" | "tiroir" | "lecteur" | "afficheur" | "tpe" | "balance" | "borne";
const PERIPHS: { k: Cle; titre: string; Icone: LucideIcon }[] = [
  { k: "imprimante", titre: "Imprimante ticket", Icone: Printer },
  { k: "tiroir", titre: "Tiroir-caisse", Icone: Archive },
  { k: "lecteur", titre: "Lecteur de codes-barres", Icone: ScanBarcode },
  { k: "afficheur", titre: "Afficheur client", Icone: Monitor },
  { k: "tpe", titre: "Terminal de paiement", Icone: CreditCard },
  { k: "balance", titre: "Balance", Icone: Scale },
  { k: "borne", titre: "Borne de prix", Icone: Tag },
];

/**
 * GYL 11 déc. : chaque périphérique est une tuile avec son icône ; un clic ouvre sa fenêtre de réglages.
 * Les champs restent dans le formulaire de la fiche caisse (fenêtres masquées) : « Enregistrer » de la fiche les garde.
 */

function Fenetre({ id, titre, Icone, open, setOpen, msg, outils, children }: { id: string; titre: string; Icone: LucideIcon; open: string | null; setOpen: (k: string | null) => void; msg: { ok: boolean; text: string } | null; outils?: ReactNode; children: ReactNode }) {
  return (
    <div className={`periph-win${open === id ? " on" : ""}`} onMouseDown={(e) => e.target === e.currentTarget && setOpen(null)}>
      <div className="periph-boite" role="dialog" aria-label={titre}>
        <div className="periph-tete"><Icone size={18} /><b>{titre}</b><span className="spacer" /><button type="button" className="icon-btn" aria-label="Fermer" onClick={() => setOpen(null)}><X size={18} /></button></div>
        <div className="periph-corps">{children}</div>
        <div className="periph-pied">{msg && open === id && <span className={msg.ok ? "ok" : "error"} role="status">{msg.text}</span>}{outils}<span className="spacer" /><button type="button" className="btn btn-primary btn-sm" onClick={() => setOpen(null)}>OK</button></div>
      </div>
    </div>
  );
}

/** Onglet Périphériques de la fiche caisse : réglages enregistrés avec la caisse, association et tests sur cet appareil. */
export function PeripheriquesForm({ caisse, code, per, perso = [] }: { caisse: string; code?: string; per: Peripheriques; perso?: ModelePeripherique[] }) {
  const box = useRef<HTMLDivElement>(null);
  // Modèles du catalogue + modèles ajoutés par le gérant.
  const [mesModeles, setMesModeles] = useState(perso);
  const modeles = [...CATALOGUE, ...mesModeles];
  /** Écrit une valeur dans un champ du formulaire (sélection d'un modèle). */
  const poser = (nom: string, val: string | undefined) => {
    if (val === undefined) return;
    const el = box.current?.closest("form")?.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${nom}"]`);
    if (el && (el.tagName !== "SELECT" || [...(el as HTMLSelectElement).options].some((o) => o.value === val))) el.value = val;
  };
  const choix = (type: TypeModele, name: string, valeur: string, onChoix: (m: ModelePeripherique) => void) => (
    <ChoixModele type={type} name={name} valeur={valeur} modeles={modeles} setModeles={setMesModeles} onChoix={onChoix} />
  );
  const [cx, setCx] = useState(per.imprimante.connexion);
  const [tir, setTir] = useState(per.tiroir.branchement);
  const [aff, setAff] = useState(per.afficheur.type);
  const [tpe, setTpe] = useState(per.tpe.type);
  const [borne, setBorne] = useState(per.borne.type);
  const [assoc, setAssoc] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [compat, setCompat] = useState(true);
  const [open, setOpen] = useState<string | null>(null);
  const T = (k: Cle) => PERIPHS.find((x) => x.k === k)!;
  // Périphériques supplémentaires (plusieurs imprimantes, bornes, imprimantes A4…).
  const [autres, setAutres] = useState<PeripheriqueAutre[]>(per.autres ?? []);
  const nb = (t: TypeAutre) => autres.filter((a) => a.type === t).length;
  function ajouter(t: TypeAutre) {
    const id = `p${Date.now().toString(36)}`;
    setAutres((l) => [...l, { id, type: t, nom: `${TYPES_AUTRES[t].titre} ${nb(t) + (t === "a4" ? 1 : 2)}`, r: {} }]);
  }
  const ajoutBtn = (t: TypeAutre) => <button type="button" className="btn btn-sm" onClick={() => ajouter(t)}><Plus size={14} /> Ajouter {t === "a4" ? "une imprimante A4" : `un${["imprimante", "balance", "borne"].includes(t) ? "e" : ""} ${TYPES_AUTRES[t].titre.toLowerCase()}`}</button>;
  const blocAutres = (t: TypeAutre) => autres.filter((a) => a.type === t).map((a) => (
    <fieldset key={a.id} className="periph-autre">
      <legend>{a.nom || TYPES_AUTRES[a.type].titre}</legend>
      <input type="hidden" name="pa_id" value={a.id} />
      <input type="hidden" name={`pa_type_${a.id}`} value={a.type} />
      <div className="form-grid">
        <div className="field"><label htmlFor={`pa_nom_${a.id}`}>Nom</label><input id={`pa_nom_${a.id}`} name={`pa_nom_${a.id}`} value={a.nom} maxLength={40} onChange={(e) => { const v = e.target.value; setAutres((l) => l.map((x) => (x.id === a.id ? { ...x, nom: v } : x))); }} /></div>
        {TYPES_AUTRES[a.type].champs.map((c) => {
          const id = `pa_${a.id}_${c.k}`;
          const v = valeurAutre(a, c);
          if (c.k === "modele") return <div key={c.k} style={{ display: "contents" }}>{choix(a.type as TypeModele, id, String(v), (m) => {
            for (const [k, val] of Object.entries(m.defauts ?? {})) poser(`pa_${a.id}_${k}`, val);
            if (a.type === "balance") poser(`pa_${a.id}_protocole`, m.defauts?.protocole ?? m.protocole.slice(0, 40));
          })}</div>;
          if (c.type === "bool") return <label key={c.k} className="chk" style={{ alignSelf: "end" }}><input type="checkbox" name={id} defaultChecked={v === true} /><span>{c.label}</span></label>;
          return (
            <div className="field" key={c.k}>
              <label htmlFor={id}>{c.label}</label>
              {c.type === "select"
                ? <select id={id} name={id} defaultValue={String(v)}>{c.options!.map(([o, l]) => <option key={o} value={o}>{l}</option>)}</select>
                : <input id={id} name={id} type={c.type === "number" ? "number" : "text"} defaultValue={String(v)} maxLength={c.max} />}
            </div>
          );
        })}
        <button type="button" className="btn btn-sm btn-danger periph-suppr" onClick={() => setAutres((l) => l.filter((x) => x.id !== a.id))}><Trash2 size={14} /> Supprimer</button>
      </div>
    </fieldset>
  ));
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open]);
  // Résumé affiché sous chaque tuile.
  const resume: Record<Cle, string> = {
    imprimante: `${{ systeme: "Système", usb: "USB", serie: "Série", reseau: "Réseau", service: "Service" }[cx]} · ${per.imprimante.largeur} mm`,
    tiroir: { imprimante: "Sur l'imprimante", independant: "Indépendant", aucun: "Aucun" }[tir],
    lecteur: { clavier: "Clavier", camera: "Caméra", serie: "Série" }[per.lecteur.mode],
    afficheur: { aucun: "Aucun", ecran: "Second écran", serie: "Série" }[aff],
    tpe: { aucun: "Aucun", autonome: "Autonome", connecte: "Relié" }[tpe],
    balance: { aucun: "Aucune", serie: "Série", usb: "USB" }[per.balance.type],
    borne: { aucune: "Aucune", ecran: "Écran", reseau: "Réseau" }[borne],
  };

  // Réglages tels qu'ils sont à l'écran (même non enregistrés), pour les tests.
  function current(): Peripheriques {
    const f = new FormData(box.current!.closest("form")!);
    const g = (k: string) => String(f.get(k) ?? "");
    return {
      ...per,
      imprimante: { connexion: g("imp_connexion") as Peripheriques["imprimante"]["connexion"], nom: g("imp_nom"), adresse: g("imp_adresse"), largeur: g("imp_largeur") === "58" ? 58 : 80, charset: g("imp_charset") as Peripheriques["imprimante"]["charset"], coupe: f.get("imp_coupe") === "on", vitesse: Number(g("imp_vitesse")) || 9600 },
      tiroir: { branchement: g("tir_branchement") as Peripheriques["tiroir"]["branchement"], broche: g("tir_broche") === "1" ? 1 : 0, impulsion: Number(g("tir_impulsion")) || 100 },
    };
  }

  useEffect(() => {
    const imp = { ...per.imprimante, connexion: cx };
    setCompat(!liaisonDirecte(imp) || navigateurCompatible(imp));
    setAssoc(null);
    if (liaisonDirecte(imp)) appareilAssocie(imp).then(setAssoc);
  }, [cx, per.imprimante]);

  async function run(fn: () => Promise<void>, ok: string) {
    setMsg(null);
    try { await fn(); setMsg({ ok: true, text: ok }); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
  }
  const testTicket = () => {
    const p = current();
    if (!liaisonDirecte(p.imprimante)) {
      const w = window.open("", "_blank", "width=420,height=600");
      if (!w) return setMsg({ ok: false, text: "Fenêtre bloquée par le navigateur." });
      const width = p.imprimante.largeur === 58 ? "58mm" : "80mm";
      w.document.write(`<html><head><title>Ticket de test</title><style>body{font-family:'Courier New',monospace;width:${width};margin:0 auto;font-size:12px}h3,p.c{text-align:center}</style></head><body>${testLines(caisse, p.imprimante.largeur).map((l) => { const c = l.startsWith("^"); const t = l.replace(/^[\^=*]+/, ""); return c ? `<p class="c">${t}</p>` : `<p>${t}</p>`; }).join("")}<script>window.print()<\/script></body></html>`);
      w.document.close();
      return setMsg({ ok: true, text: "Ticket de test envoyé à l'impression du système." });
    }
    run(() => envoyer(p.imprimante, ticketBytes(testLines(caisse, p.imprimante.largeur), p.imprimante)), "Ticket de test envoyé à l'imprimante.");
  };
  const testTiroir = () => {
    const p = current();
    if (p.tiroir.branchement === "aucun") return setMsg({ ok: false, text: "Aucun tiroir déclaré." });
    if (p.tiroir.branchement === "independant") return setMsg({ ok: false, text: "Tiroir indépendant : nécessite un pont d'impression (à venir)." });
    if (!liaisonDirecte(p.imprimante)) return setMsg({ ok: false, text: "Imprimante gérée par le système : le navigateur ne peut pas envoyer l'impulsion. Règle l'ouverture du tiroir dans le pilote de l'imprimante, ou passe en liaison USB ou série." });
    run(() => envoyer(p.imprimante, new Uint8Array(tiroirBytes(p.tiroir))), "Impulsion d'ouverture envoyée au tiroir.");
  };

  const imp = per.imprimante;
  return (
    <div className="periph" ref={box}>
      <div className="periph-tuiles">
        {PERIPHS.map(({ k, titre, Icone }) => (
          <button key={k} type="button" className="periph-tuile" onClick={() => { setMsg(null); setOpen(k); }}>
            <Icone size={26} /><b>{titre}</b><small>{resume[k]}{nb(k) ? ` · +${nb(k)}` : ""}</small>
          </button>
        ))}
        <button type="button" className="periph-tuile" onClick={() => { setMsg(null); setOpen("a4"); }}>
          <FileText size={26} /><b>Imprimante A4</b><small>{nb("a4") ? `${nb("a4")} imprimante${nb("a4") > 1 ? "s" : ""}` : "Aucune"}</small>
        </button>
      </div>
      <Fenetre id="a4" titre="Imprimante A4" Icone={FileText} open={open} setOpen={setOpen} msg={msg} outils={ajoutBtn("a4")}>
        {blocAutres("a4")}
      </Fenetre>

      <Fenetre id="imprimante" titre={T("imprimante").titre} Icone={T("imprimante").Icone} open={open} setOpen={setOpen} msg={msg} outils={ajoutBtn("imprimante")}>
      <fieldset>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="imp_connexion">Branchement</label>
            <select id="imp_connexion" name="imp_connexion" value={cx} onChange={(e) => setCx(e.target.value as typeof cx)}>
              <option value="systeme">Imprimante du système (pilote installé)</option>
              <option value="usb">USB directe (WebUSB)</option>
              <option value="serie">Série ou USB-série (WebSerial)</option>
              <option value="reseau">Réseau (adresse IP) · à venir</option>
              <option value="service">Service d&apos;impression en ligne · à venir</option>
            </select>
          </div>
          {choix("imprimante", "imp_modele", imp.modele ?? "", (m) => {
            if (m.defauts?.connexion) setCx(m.defauts.connexion as typeof cx);
            poser("imp_largeur", m.defauts?.largeur); poser("imp_charset", m.defauts?.charset);
            const nom = box.current?.closest("form")?.querySelector<HTMLInputElement>("#imp_nom");
            if (nom && !nom.value.trim()) nom.value = `${m.marque} ${m.modele}`.slice(0, 60);
          })}
          <div className="field"><label htmlFor="imp_nom">Nom</label><input id="imp_nom" name="imp_nom" defaultValue={imp.nom} maxLength={60} placeholder="Imprimante thermique 80 mm" /></div>
          {(cx === "reseau" || cx === "service") && (
            <div className="field"><label htmlFor="imp_adresse">{cx === "reseau" ? "Adresse IP et port" : "Identifiant du service"}</label><input id="imp_adresse" name="imp_adresse" defaultValue={imp.adresse} maxLength={120} placeholder={cx === "reseau" ? "192.168.1.50:9100" : ""} /></div>
          )}
          {cx !== "reseau" && cx !== "service" && <input type="hidden" name="imp_adresse" value={imp.adresse} />}
          <div className="field">
            <label htmlFor="imp_largeur">Largeur du papier</label>
            <select id="imp_largeur" name="imp_largeur" defaultValue={String(imp.largeur)}><option value="80">80 mm (48 caractères)</option><option value="58">58 mm (32 caractères)</option></select>
          </div>
          <div className="field">
            <label htmlFor="imp_charset">Jeu de caractères</label>
            <select id="imp_charset" name="imp_charset" defaultValue={imp.charset}><option value="pc858">PC858 (accents + €)</option><option value="pc850">PC850 (accents)</option><option value="wpc1252">Windows-1252</option></select>
          </div>
          {cx === "serie" && (
            <div className="field"><label htmlFor="imp_vitesse">Vitesse (bauds)</label><select id="imp_vitesse" name="imp_vitesse" defaultValue={String(imp.vitesse)}>{[9600, 19200, 38400, 57600, 115200].map((v) => <option key={v}>{v}</option>)}</select></div>
          )}
          {cx !== "serie" && <input type="hidden" name="imp_vitesse" value={imp.vitesse} />}
          <label className="chk" style={{ alignSelf: "end" }}><input type="checkbox" name="imp_coupe" defaultChecked={imp.coupe} /><span>Coupe automatique du papier</span></label>
        </div>
        {cx === "systeme" && <p className="note">Impression par la fenêtre d&apos;impression du navigateur, sur l&apos;imprimante installée dans le système. Marche partout, mais le navigateur ne peut pas ouvrir le tiroir seul : il faut régler « ouvrir le tiroir à l&apos;impression » dans le pilote de l&apos;imprimante.</p>}
        {(cx === "usb" || cx === "serie") && (
          <p className={`note ${compat ? (assoc ? "good" : "") : "warn"}`}>
            {!compat ? "Ce navigateur ne permet pas la liaison directe : utilise Chrome ou Edge sur ordinateur (pas sur iPhone ou iPad)." : assoc ? `Associée sur cet appareil : ${assoc}.` : "Aucune imprimante associée sur cet appareil."}
            {cx === "usb" && " Sous Windows, le pilote du fabricant peut réserver l'imprimante : la liaison série (port COM virtuel) est alors plus sûre."}
          </p>
        )}
        {(cx === "reseau" || cx === "service") && <p className="note warn">Nécessite un pont d&apos;impression (petit logiciel installé sur le poste ou service en ligne), pas encore disponible. Le réglage est conservé.</p>}
        <div className="row" style={{ marginTop: ".6rem" }}>
          {(cx === "usb" || cx === "serie") && <button type="button" className="btn" disabled={!compat} onClick={() => run(async () => setAssoc(await associer(current().imprimante)), "Imprimante associée à cet appareil.")}>Associer l&apos;imprimante de cet appareil</button>}
          <button type="button" className="btn" onClick={testTicket} disabled={cx === "reseau" || cx === "service"}>Tester : ticket de test</button>
        </div>
      </fieldset>
      {blocAutres("imprimante")}
      </Fenetre>

      <Fenetre id="tiroir" titre={T("tiroir").titre} Icone={T("tiroir").Icone} open={open} setOpen={setOpen} msg={msg} outils={ajoutBtn("tiroir")}>
      <fieldset>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="tir_branchement">Branchement</label>
            <select id="tir_branchement" name="tir_branchement" value={tir} onChange={(e) => setTir(e.target.value as typeof tir)}>
              <option value="imprimante">Relié à l&apos;imprimante ticket</option>
              <option value="independant">Indépendant (USB ou série) · à venir</option>
              <option value="aucun">Pas de tiroir</option>
            </select>
          </div>
          <div className="field"><label htmlFor="tir_broche">Connecteur</label><select id="tir_broche" name="tir_broche" defaultValue={String(per.tiroir.broche)}><option value="0">Broche 2 (le plus courant)</option><option value="1">Broche 5</option></select></div>
          <div className="field"><label htmlFor="tir_impulsion">Durée de l&apos;impulsion (ms)</label><input id="tir_impulsion" name="tir_impulsion" type="number" min={20} max={500} step={10} defaultValue={per.tiroir.impulsion} /></div>
        </div>
        <p className="note">Quand l&apos;ouvrir : Préférences &gt; Tiroir-caisse (espèces, chaque encaissement ou jamais). L&apos;ouverture se fait même si l&apos;impression des tickets est désactivée, à condition d&apos;une liaison USB ou série.</p>
        <div className="row" style={{ marginTop: ".6rem" }}><button type="button" className="btn" onClick={testTiroir} disabled={tir === "aucun"}>Tester : ouvrir le tiroir</button></div>
      </fieldset>
      {blocAutres("tiroir")}
      </Fenetre>

      <Fenetre id="lecteur" titre={T("lecteur").titre} Icone={T("lecteur").Icone} open={open} setOpen={setOpen} msg={msg} outils={ajoutBtn("lecteur")}>
      <fieldset>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="lec_mode">Mode</label>
            <select id="lec_mode" name="lec_mode" defaultValue={per.lecteur.mode}><option value="clavier">Émulation clavier (USB ou Bluetooth)</option><option value="camera">Caméra de l&apos;appareil · à venir</option><option value="serie">Série · à venir</option></select>
          </div>
          <div className="field">
            <label htmlFor="lec_suffixe">Fin de lecture</label>
            <select id="lec_suffixe" name="lec_suffixe" defaultValue={per.lecteur.suffixe}><option value="entree">Entrée</option><option value="tab">Tabulation</option><option value="aucun">Aucune</option></select>
          </div>
          <div className="field"><label htmlFor="lec_test">Tester : scanne un code ici</label><input id="lec_test" placeholder="Code lu…" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); setMsg({ ok: true, text: `Code lu : ${(e.target as HTMLInputElement).value}` }); (e.target as HTMLInputElement).value = ""; } }} /></div>
        </div>
        <p className="note good">En mode clavier, le lecteur marche déjà : le code lu arrive dans la recherche de l&apos;écran de vente.</p>
      </fieldset>
      {blocAutres("lecteur")}
      </Fenetre>

      <Fenetre id="afficheur" titre={T("afficheur").titre} Icone={T("afficheur").Icone} open={open} setOpen={setOpen} msg={msg} outils={ajoutBtn("afficheur")}>
      <fieldset>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="aff_type">Type</label>
            <select id="aff_type" name="aff_type" value={aff} onChange={(e) => setAff(e.target.value as typeof aff)}><option value="aucun">Aucun</option><option value="ecran">Second écran (fenêtre client) · à venir</option><option value="serie">Afficheur 2 lignes série · à venir</option></select>
          </div>
          {choix("afficheur", "aff_modele", per.afficheur.modele ?? "", (m) => { if (aff === "aucun") setAff((m.defauts?.type as typeof aff) ?? "serie"); })}
          <div className="field"><label htmlFor="aff_message">Message d&apos;accueil</label><input id="aff_message" name="aff_message" defaultValue={per.afficheur.message} maxLength={40} /></div>
        </div>
        {aff !== "aucun" && <p className="note warn">Réglage conservé ; l&apos;affichage client arrive dans une prochaine version. <Later /></p>}
      </fieldset>
      {blocAutres("afficheur")}
      </Fenetre>

      <Fenetre id="tpe" titre={T("tpe").titre} Icone={T("tpe").Icone} open={open} setOpen={setOpen} msg={msg} outils={ajoutBtn("tpe")}>
      <fieldset>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="tpe_type">Type</label>
            <select id="tpe_type" name="tpe_type" value={tpe} onChange={(e) => setTpe(e.target.value as typeof tpe)}><option value="aucun">Aucun</option><option value="autonome">Autonome (montant saisi sur le terminal)</option><option value="connecte">Relié à la caisse · à venir</option></select>
          </div>
          {tpe === "connecte" && (<>
            <div className="field"><label htmlFor="tpe_connexion">Connexion</label><select id="tpe_connexion" name="tpe_connexion" defaultValue={per.tpe.connexion}><option value="">—</option><option value="usb">USB</option><option value="serie">Série</option><option value="reseau">Réseau</option></select></div>
            <div className="field"><label htmlFor="tpe_adresse">Adresse ou port</label><input id="tpe_adresse" name="tpe_adresse" defaultValue={per.tpe.adresse} maxLength={120} /></div>
          </>)}
        </div>
        {tpe === "connecte" && <p className="note warn">L&apos;envoi du montant au terminal dépend du fabricant et de la banque (protocole du terminal) : à venir. <Later /></p>}
      </fieldset>
      {blocAutres("tpe")}
      </Fenetre>

      <Fenetre id="balance" titre={T("balance").titre} Icone={T("balance").Icone} open={open} setOpen={setOpen} msg={msg} outils={ajoutBtn("balance")}>
      <fieldset>
        <div className="form-grid">
          <div className="field"><label htmlFor="bal_type">Type</label><select id="bal_type" name="bal_type" defaultValue={per.balance.type}><option value="aucun">Aucune</option><option value="serie">Série · à venir</option><option value="usb">USB · à venir</option></select></div>
          {choix("balance", "bal_modele", per.balance.modele ?? "", (m) => {
            poser("bal_protocole", (m.defauts?.protocole ?? m.protocole).slice(0, 40));
            const t = box.current?.closest("form")?.querySelector<HTMLSelectElement>("#bal_type");
            if (t && t.value === "aucun") t.value = "serie";
          })}
          <div className="field"><label htmlFor="bal_protocole">Protocole ou modèle</label><input id="bal_protocole" name="bal_protocole" defaultValue={per.balance.protocole} maxLength={40} /></div>
        </div>
      </fieldset>
      {blocAutres("balance")}
      </Fenetre>

      <Fenetre id="borne" titre={T("borne").titre} Icone={T("borne").Icone} open={open} setOpen={setOpen} msg={msg} outils={ajoutBtn("borne")}>
      <fieldset>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="bor_type">Type</label>
            <select id="bor_type" name="bor_type" value={borne} onChange={(e) => setBorne(e.target.value as typeof borne)}><option value="aucune">Aucune</option><option value="ecran">Tablette ou écran (page borne)</option><option value="reseau">Borne réseau (IP) · à venir</option></select>
          </div>
          <div className="field"><label htmlFor="bor_nom">Nom</label><input id="bor_nom" name="bor_nom" defaultValue={per.borne.nom} maxLength={40} /></div>
          {borne === "reseau" && <div className="field"><label htmlFor="bor_adresse">Adresse IP et port</label><input id="bor_adresse" name="bor_adresse" defaultValue={per.borne.adresse} maxLength={120} /></div>}
          <div className="field"><label htmlFor="bor_message">Message d&apos;attente</label><input id="bor_message" name="bor_message" defaultValue={per.borne.message} maxLength={60} /></div>
          <div className="field"><label htmlFor="bor_delai">Affichage du prix (s)</label><input id="bor_delai" name="bor_delai" type="number" min={2} max={60} defaultValue={per.borne.delai} /></div>
        </div>
        {borne === "ecran" && code && <p className="note good"><a href={`/app/borne?caisse=${code}`} target="_blank" rel="noreferrer">Ouvrir la borne de prix</a></p>}
      </fieldset>
      {blocAutres("borne")}
      </Fenetre>

      {msg && !open && <p className={msg.ok ? "ok" : "error"} role="status">{msg.text}</p>}
    </div>
  );
}
