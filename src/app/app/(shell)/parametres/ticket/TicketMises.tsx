"use client";
// Mises en page du ticket : modèles proposés et de l'entreprise, aperçu en direct, informations à cocher et ordre des blocs.
import { useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { TicketRendu, styleTicket } from "@/components/TicketRendu";
import { BLOCS_TICKET, MISES_FOURNIES, type BlocTicket, type MiseTicket, type TicketData } from "@/lib/tickets-modeles";
import { saveTicketMises } from "../actions";

export function TicketMises({ persos: init, defaut, data, ouvrir }: { persos: MiseTicket[]; defaut: string; data: TicketData; ouvrir?: string }) {
  const [persos, setPersos] = useState(init);
  const tous = [...MISES_FOURNIES, ...persos];
  const [m, setM] = useState<MiseTicket | null>(() => tous.find((x) => x.id === ouvrir) ?? null);
  const [vue, setVue] = useState<"vignettes" | "liste">("vignettes");
  const [glisse, setGlisse] = useState<BlocTicket | null>(null);
  const maj = (f: (x: MiseTicket) => void) => { if (!m) return; const x = structuredClone(m); f(x); setM(x); };
  const nouveau = (x: MiseTicket) => ({ ...structuredClone(x), id: `t-${Date.now().toString(36)}`, nom: x.fourni ? `${x.nom} (perso)` : `${x.nom} (copie)`, fourni: undefined });
  const deplacer = (k: BlocTicket, vers: number) => maj((x) => { const o = x.ordre.filter((b) => b !== k); o.splice(Math.max(0, Math.min(o.length, vers)), 0, k); x.ordre = o; });
  // Liste envoyée à l'enregistrement : la mise en page ouverte remplace sa version enregistrée (ou s'ajoute).
  const aEnvoyer = m && !m.fourni ? (persos.some((x) => x.id === m.id) ? persos.map((x) => (x.id === m.id ? m : x)) : [...persos, m]) : persos;

  const apercu = (x: MiseTicket, petit = false) => (
    <div className={`ticket${(x.largeur || 80) === 58 ? " t58" : ""} apercu tk-mise${petit ? " tk-mini" : ""}`} style={styleTicket(x)}><TicketRendu m={x} d={data} /></div>
  );

  if (!m && vue === "liste") {
    return (
      <>
        <div className="row" style={{ marginBottom: ".4rem" }}><button type="button" className="btn btn-sm" onClick={() => setVue("vignettes")}>Vignettes</button><button type="button" className="btn btn-sm btn-primary">Liste</button></div>
        <table className="list">
          <thead><tr><th>Modèle</th><th>Origine</th><th>Papier</th><th>Particularités</th><th></th></tr></thead>
          <tbody>{tous.map((x) => (
            <tr key={x.id}>
              <td><b>{x.nom}</b>{x.id === defaut && <span className="badge docm-badge">Par défaut</span>}</td>
              <td>{x.fourni ? "Proposé" : "De l'entreprise"}</td>
              <td>{x.largeur ? `${x.largeur} mm` : "Selon l'imprimante"}</td>
              <td>{[x.dessinBarres ? "dessin du code-barres" : "", x.totalCadre ? "total encadré" : "", x.remisesEnAvant ? "prix barrés" : "", x.sansPrix ? "sans prix" : ""].filter(Boolean).join(" · ")}</td>
              <td><button type="button" className="btn btn-sm btn-primary" onClick={() => setM(structuredClone(x))}>Ouvrir</button></td>
            </tr>
          ))}</tbody>
        </table>
      </>
    );
  }
  if (!m) {
    return (
      <>
      <div className="row" style={{ marginBottom: ".4rem" }}><button type="button" className="btn btn-sm btn-primary">Vignettes</button><button type="button" className="btn btn-sm" onClick={() => setVue("liste")}>Liste</button></div>
      <div className="tk-mises">
        {tous.map((x) => (
          <div key={x.id} className={`docm-carte tk-carte${x.id === defaut ? " defaut" : ""}`}>
            <button type="button" className="docm-vignette" onClick={() => setM(structuredClone(x))} aria-label={`Ouvrir ${x.nom}`}>{apercu(x, true)}</button>
            <div className="docm-info"><b>{x.nom}</b><span className="muted">{x.fourni ? "Proposée" : "De l'entreprise"}{x.id === defaut && <span className="badge docm-badge">Par défaut</span>}</span></div>
            <form action={saveTicketMises} className="docm-actions">
              <input type="hidden" name="mises" value={JSON.stringify(persos)} />
              <button type="button" className="btn btn-sm btn-primary" onClick={() => setM(x.fourni ? nouveau(x) : structuredClone(x))}>{x.fourni ? "Personnaliser" : "Modifier"}</button>
              {x.id !== defaut && !x.sansPrix && <button className="btn btn-sm" name="defaut" value={x.id}>Par défaut</button>}
              {!x.fourni && <button className="btn btn-sm btn-danger" onClick={() => setPersos(persos.filter((y) => y.id !== x.id))} formAction={async (f) => { f.set("mises", JSON.stringify(persos.filter((y) => y.id !== x.id))); await saveTicketMises(f); }}>Supprimer</button>}
            </form>
          </div>
        ))}
      </div>
      </>
    );
  }

  return (
    <div className="tk-edit">
      <form action={saveTicketMises} className="card tk-reglages">
        <input type="hidden" name="mises" value={JSON.stringify(aEnvoyer)} />
        <input type="hidden" name="ouvrir" value={m.id} />
        <div className="etq-ligne">
          <label>Nom <input value={m.nom} onChange={(e) => maj((x) => { x.nom = e.target.value.slice(0, 60); })} style={{ width: "14rem" }} aria-label="Nom de la mise en page" /></label>
          <label>Largeur <select value={m.largeur} onChange={(e) => maj((x) => { x.largeur = Number(e.target.value) as MiseTicket["largeur"]; })}><option value={0}>Selon l&apos;imprimante</option><option value={80}>80 mm</option><option value={58}>58 mm</option></select></label>
          <label>Police <select value={m.police} onChange={(e) => maj((x) => { x.police = e.target.value === "sans" ? "sans" : "mono"; })}><option value="mono">Machine (chasse fixe)</option><option value="sans">Arial</option></select></label>
          <label>Taille <input className="mm" inputMode="numeric" value={m.taille} onChange={(e) => maj((x) => { x.taille = Math.min(16, Math.max(9, Number(e.target.value) || 12)); })} /> px</label>
          <label>Séparateurs <select value={m.separateur} onChange={(e) => maj((x) => { x.separateur = e.target.value as MiseTicket["separateur"]; })}><option value="tirets">Tirets</option><option value="plein">Trait plein</option><option value="double">Double trait</option><option value="points">Pointillés</option><option value="etoiles">Étoiles</option><option value="aucun">Aucun</option></select></label>
          <label>En-tête <select value={m.alignEntete} onChange={(e) => maj((x) => { x.alignEntete = e.target.value === "gauche" ? "gauche" : "centre"; })}><option value="centre">Centré</option><option value="gauche">À gauche</option></select></label>
          <label>Titre <input value={m.titre} onChange={(e) => maj((x) => { x.titre = e.target.value.slice(0, 40); if (x.titre) x.masques = x.masques.filter((k) => k !== "titre"); })} placeholder="ex. TICKET CADEAU" style={{ width: "9rem" }} /></label>
        </div>
        <div className="etq-ligne">
          <label className="chk se-chk"><input type="checkbox" checked={m.detailLigne} onChange={(e) => maj((x) => { x.detailLigne = e.target.checked; })} /><span>Quantité × prix sous l&apos;article</span></label>
          <label className="chk se-chk"><input type="checkbox" checked={!!m.remisesEnAvant} onChange={(e) => maj((x) => { x.remisesEnAvant = e.target.checked; })} /><span>Prix barré et remise sur sa ligne</span></label>
          <label className="chk se-chk"><input type="checkbox" checked={m.totalGrand} onChange={(e) => maj((x) => { x.totalGrand = e.target.checked; })} /><span>Total en grand</span></label>
          <label className="chk se-chk"><input type="checkbox" checked={!!m.totalCadre} onChange={(e) => maj((x) => { x.totalCadre = e.target.checked; })} /><span>Total encadré</span></label>
          <label className="chk se-chk"><input type="checkbox" checked={!!m.dessinBarres} onChange={(e) => maj((x) => { x.dessinBarres = e.target.checked; })} /><span>Dessin du code-barres sous l&apos;article</span></label>
          {m.dessinBarres && <label>Taille du code-barres <select value={m.tailleBarres ?? "grand"} onChange={(e) => maj((x) => { x.tailleBarres = e.target.value === "petit" || e.target.value === "moyen" ? e.target.value : "grand"; })}><option value="petit">Petit (25 mm)</option><option value="moyen">Moyen (38 mm)</option><option value="grand">Grand (50 mm)</option></select></label>}
          <label>Nom de l&apos;enseigne <select value={m.enteteStyle ?? "normal"} onChange={(e) => maj((x) => { x.enteteStyle = e.target.value === "grand" || e.target.value === "inverse" ? e.target.value : "normal"; })}><option value="normal">Normal</option><option value="grand">En grand</option><option value="inverse">Blanc sur noir</option></select></label>
          <label className="chk se-chk"><input type="checkbox" checked={m.sansPrix} onChange={(e) => maj((x) => { x.sansPrix = e.target.checked; })} /><span>Sans prix (ticket cadeau)</span></label>
        </div>
        <h3>Informations et ordre <small className="muted">(glisser pour déplacer)</small></h3>
        <ul className="docm-ordre">
          {m.ordre.map((k, i) => {
            const b = BLOCS_TICKET.find((x) => x.key === k)!;
            const verrou = b.obligatoire && !(m.sansPrix && k === "total");
            return (
              <li key={k} draggable onDragStart={() => setGlisse(k)} onDragOver={(e) => e.preventDefault()} onDrop={() => { if (glisse) deplacer(glisse, i); setGlisse(null); }} className={glisse === k ? "glisse" : ""}>
                <span className="docm-poignee" aria-hidden>⋮⋮</span>
                <label className="chk se-chk"><input type="checkbox" checked={verrou || !m.masques.includes(k)} disabled={verrou} onChange={(e) => maj((x) => { x.masques = e.target.checked ? x.masques.filter((y) => y !== k) : [...x.masques, k]; })} /><span>{b.label}</span></label>
                {verrou && <small className="muted">obligatoire</small>}
                <span className="spacer" />
                <button type="button" className="icon-btn" aria-label="Monter" onClick={() => deplacer(k, i - 1)} disabled={i === 0}><ArrowUp size={14} /></button>
                <button type="button" className="icon-btn" aria-label="Descendre" onClick={() => deplacer(k, i + 1)} disabled={i === m.ordre.length - 1}><ArrowDown size={14} /></button>
              </li>
            );
          })}
        </ul>
        <div className="se-actions" style={{ marginTop: ".6rem" }}>
          {m.fourni
            ? <button type="button" className="btn btn-primary" onClick={() => setM(nouveau(m))}>Personnaliser cette mise en page</button>
            : <button className="btn btn-primary">Enregistrer</button>}
          {!m.fourni && !m.sansPrix && <button className="btn" name="defaut" value={m.id}>Enregistrer et utiliser par défaut</button>}
          <button type="button" className="btn" onClick={() => setM(null)}>← Toutes les mises en page</button>
        </div>
      </form>
      <div className="tk-apercu">{apercu(m)}</div>
    </div>
  );
}
