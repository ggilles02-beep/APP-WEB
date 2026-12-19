import { FUSEAU } from "@/lib/fuseau";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { lireRapport } from "@/lib/rapports";
import { ExcelRapport } from "@/components/ExcelRapport";
import { ApercuBarre } from "@/components/ApercuBarre";

const fr = (n: string | number) => (typeof n === "number" ? n.toLocaleString("fr-FR") : n);

/** Rapport imprimable (A4) : calcul du prix de revient, import… */
export default async function RapportPage({ searchParams }: { searchParams: Promise<{ id?: string; retour?: string }> }) {
  const { tenant } = await requireUser();
  const { id, retour } = await searchParams;
  const r = id ? await lireRapport(tenant.id, id) : null;
  if (!r) notFound();
  const quand = new Date(r.date).toLocaleString("fr-FR", { timeZone: FUSEAU, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  return (
    <div className="rp">
      <style>{`
        body:has(.rp) { background: #e5e7eb; }
        .rp { max-width: 198mm; box-sizing: border-box; margin: 4mm auto; padding: 8mm 8mm; box-shadow: 0 2px 10px rgba(0,0,0,.15); font: 11px/1.35 system-ui, sans-serif; color: #111; background: #fff; }
        .rp-barre { display: flex; justify-content: center; gap: .5rem; margin-bottom: 4mm; }
        .rp header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0e3a5f; padding-bottom: 3mm; margin-bottom: 4mm; }
        .rp h1 { font-size: 16px; margin: 0 0 1mm; color: #0e3a5f; }
        .rp .soc { font-weight: 700; font-size: 13px; }
        .rp dl { display: grid; grid-template-columns: max-content 1fr; gap: 1mm 4mm; margin: 0 0 4mm; }
        .rp dt { color: #555; } .rp dd { margin: 0; font-weight: 600; }
        .rp .cpt { display: flex; gap: 3mm; flex-wrap: wrap; margin-bottom: 4mm; }
        .rp .cpt div { border: 1px solid #cbd5e1; border-radius: 2mm; padding: 1.5mm 3mm; } .rp .cpt b { font-size: 13px; display: block; }
        .rp h2 { font-size: 12px; margin: 5mm 0 1.5mm; color: #0e3a5f; }
        .rp table { width: 100%; border-collapse: collapse; }
        .rp th, .rp td { border-bottom: 1px solid #e2e8f0; padding: 1mm 1.2mm; text-align: left; vertical-align: top; }
        .rp td.n, .rp th { white-space: nowrap; }
        .rp th { background: #f1f5f9; font-size: 10px; text-transform: uppercase; }
        .rp td.n, .rp th.n { text-align: right; } .rp tfoot td { font-weight: 700; border-top: 1.5px solid #0e3a5f; }
        .rp .notes { margin-top: 4mm; color: #444; }
        @page { size: A4; margin: 10mm; }
        @media print { body:has(.rp) { background: #fff; } .rp-barre { display: none; } .rp { padding: 0; margin: 0; max-width: none; box-shadow: none; } .rp tr { break-inside: avoid; } }
      `}</style>
      <div className="rp-barre no-print"><ApercuBarre cible=".rp" fichier={r.titre} retour={retour?.startsWith("/app/") ? retour : undefined} /><ExcelRapport titre={r.titre} infos={r.infos} sections={r.sections} /></div>
      <header>
        <div><h1>{r.titre}</h1><div>{quand} · {r.par}</div></div>
        <div className="soc">{tenant.name}</div>
      </header>
      {r.infos.length > 0 && <dl>{r.infos.flatMap(([k, v]) => [<dt key={`t${k}`}>{k}</dt>, <dd key={`d${k}`}>{v}</dd>])}</dl>}
      {r.compteurs && <div className="cpt">{r.compteurs.map(([k, v]) => <div key={k}><b>{fr(v)}</b>{k}</div>)}</div>}
      {r.sections.map((s) => (
        <section key={s.titre}>
          <h2>{s.titre}</h2>
          {s.lignes.length ? (
            <table>
              <thead><tr>{s.colonnes.map((c, i) => <th key={c} className={s.num?.includes(i) ? "n" : undefined}>{c}</th>)}</tr></thead>
              <tbody>{s.lignes.map((l, j) => <tr key={j}>{l.map((v, i) => <td key={i} className={s.num?.includes(i) ? "n" : undefined}>{fr(v)}</td>)}</tr>)}</tbody>
              {s.total && <tfoot><tr>{s.total.map((v, i) => <td key={i} className={s.num?.includes(i) ? "n" : undefined}>{fr(v)}</td>)}</tr></tfoot>}
            </table>
          ) : <p>Aucune ligne.</p>}
        </section>
      ))}
      {r.notes?.length ? <div className="notes">{r.notes.map((n) => <p key={n}>{n}</p>)}</div> : null}
    </div>
  );
}
