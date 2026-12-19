import { FUSEAU } from "@/lib/fuseau";
import { dateFr } from "@/lib/dates";
import { ChoixEtablissements } from "@/components/ChoixEtablissements";
import { codesEtab } from "@/lib/stock-etab";
import { etablissementsFor } from "@/lib/societe";
import { RechercheAssistee } from "@/components/RechercheAssistee";
import { contient } from "@/lib/recherche-texte";
import { ZoneAjustee } from "@/components/ZoneAjustee";
import Link from "next/link";
import { TableauColonnes, type ColDef, type LigneT } from "@/components/TableauColonnes";
import { colonnesInitiales } from "@/lib/stock-colonnes";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRight } from "@/lib/auth";
import { euros } from "@/lib/money";
import { STATUTS, TYPES, estType, modifiable, naturesActives, refDoc, signe, statut, type TypeDoc } from "@/lib/negoce";
const jj = (x?: string | null) => dateFr(x);

type SP = { vendeur?: string; caisse?: string; origine?: string; etab?: string; type?: string; client?: string; statut?: string; du?: string; au?: string; q?: string; ok?: string };

/** Liste des pièces de vente négoce (consultation, ou seulement les pièces modifiables). */
export async function DocsListe({ mode, searchParams }: { mode: "consultation" | "modification"; searchParams: Promise<SP> }) {
  const { tenant, ecrire } = await requireRight("gestion");
  const sp = await searchParams;
  const base = `/app/negoce/${mode}`;
  const etabs = etablissementsFor(tenant.settings).etablissements;
  const etab = codesEtab(sp.etab, tenant.settings);
  const all = await db.query.salesDocs.findMany({ where: eq(schema.salesDocs.tenantId, tenant.id), orderBy: [desc(schema.salesDocs.date), desc(schema.salesDocs.createdAt)] });
  const vendeurs = [...new Set(all.map((d) => d.createdBy).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"));
  const caisses = [...new Set(all.map((d) => d.infos?.caisse).filter((x): x is string => !!x))].sort();
  const ici = `${base}?${new URLSearchParams(Object.entries({ origine: sp.origine, type: sp.type, etab: etab.join(",") || undefined, client: sp.client, vendeur: sp.vendeur, caisse: sp.caisse, statut: sp.statut, du: sp.du, au: sp.au, q: sp.q }).filter(([, v]) => v !== undefined) as [string, string][]).toString()}`;
  const q = (sp.q ?? "").trim().toLowerCase();
  // GYL 10 déc. : par défaut, les dates du filtre sont celles du jour ; « Tout afficher » les vide.
  const auj = new Date().toLocaleDateString("sv-SE", { timeZone: FUSEAU });
  const du = sp.du ?? auj, au = sp.au ?? auj;
  const origDe = (d: { infos?: { origine?: string } | null }) => (d.infos?.origine === "caisse" ? "caisse" : "negoce");
  const rows = all.filter((d) =>
    (!sp.origine || origDe(d) === sp.origine) && (!sp.type || d.type === sp.type) && (!sp.client || contient(d.customerName, sp.client)) &&
    (!sp.vendeur || d.createdBy === sp.vendeur) && (!sp.caisse || d.infos?.caisse === sp.caisse) &&
    (!sp.statut || d.status === sp.statut) && (!etab.length || etab.includes(d.infos?.etablissement ?? "")) && (!du || d.date >= du) && (!au || d.date <= au) &&
    (!q || refDoc(d.type, d.number).toLowerCase().includes(q) || (d.customerRef ?? "").toLowerCase().includes(q) || d.lines.some((l) => l.name.toLowerCase().includes(q))));
  const qte = (d: (typeof all)[number]) => d.lines.reduce((t, l) => t + (Number(l.qty) || 0), 0);
  // Statuts proposés : ceux de la nature choisie, sinon tous (libellé unique).
  const statuts: [string, string][] = estType(sp.type)
    ? Object.entries(STATUTS[sp.type]).map(([k, v]) => [k, v.label])
    : [...new Map(Object.values(STATUTS).flatMap((m) => Object.entries(m).map(([k, v]) => [k, v.label] as [string, string]))).entries()];
  const colonnes: ColDef[] = [
    { cle: "piece", label: "Pièce", groupe: "Pièce" }, { cle: "numero", label: "N°", groupe: "Pièce" }, { cle: "origine", label: "Origine", groupe: "Pièce" }, { cle: "date", label: "Date", groupe: "Pièce" },
    { cle: "client", label: "Client", groupe: "Pièce" }, { cle: "refclient", label: "Réf. client", groupe: "Pièce" }, { cle: "vendeur", label: "Vendeur", groupe: "Pièce" }, { cle: "caisse", label: "Caisse", groupe: "Pièce" },
    { cle: "lignes", label: "Lignes", groupe: "Montants", num: true }, { cle: "qte", label: "Quantité", groupe: "Montants", num: true }, { cle: "ht", label: "Montant HT", groupe: "Montants", num: true, accent: true },
    { cle: "ttc", label: "Montant TTC", groupe: "Montants", num: true }, { cle: "statut", label: "Statut", groupe: "Pièce" },
    ...(mode === "modification" ? [{ cle: "actions", label: "Actions", groupe: "Pièce" }] : []),
  ];
  const tableId = `tbl-negoce-${mode}`;
  const initial = await colonnesInitiales(tableId, colonnes, ["piece", "numero", "origine", "date", "client", "refclient", "lignes", "qte", "ht", "statut", ...(mode === "modification" ? ["actions"] : [])]);
  const lignes: LigneT[] = rows.map((d) => {
    const st = statut(d.type, d.status);
    const mod = mode === "modification" && modifiable(d) && ecrire;
    return {
      id: d.id, href: mode === "consultation" ? `/app/negoce/fiche?id=${d.id}&lecture=1&retour=${encodeURIComponent(ici)}` : `/app/negoce/fiche?id=${d.id}`,
      cells: { piece: TYPES[d.type as TypeDoc]?.court ?? d.type, numero: refDoc(d.type, d.number), origine: origDe(d) === "caisse" ? "● Caisse" : "● Négoce", date: jj(d.date), client: d.customerName, refclient: d.customerRef ?? "", vendeur: d.createdBy ?? "", caisse: d.infos?.caisse ?? "",
        lignes: String(d.lines.length), qte: qte(d).toLocaleString("fr-FR"), ht: euros(signe(d.type) * d.totalHtCents), ttc: euros(signe(d.type) * d.totalTtcCents), statut: st.label,
        actions: mode === "modification" && !mod ? "Non modifiable" : "" },
      brut: { qte: qte(d), ht: (signe(d.type) * d.totalHtCents) / 100, ttc: (signe(d.type) * d.totalTtcCents) / 100 },
      tons: { origine: origDe(d) === "caisse" ? "#0e3a5f" : "#0f766e", statut: st.color },
      liens: mod ? { actions: { href: `/app/negoce/fiche?id=${d.id}`, label: "Modifier" } } : undefined,
    };
  });
  return (
    <>
      <h1>{mode === "consultation" ? "Consultation des ventes négoce" : "Modification des ventes négoce"}</h1>
      {sp.ok && <p className="ok">✅ {sp.ok}</p>}
      <form data-filtres key={`${sp.origine}|${sp.type}|${sp.etab}|${sp.client}|${sp.vendeur}|${sp.caisse}|${sp.statut}|${du}|${au}`} className="card row ach-filtres" style={{ alignItems: "center", marginBottom: ".5rem" }}>
        <div className="field"><label htmlFor="f-or">Origine</label>
          <select id="f-or" name="origine" defaultValue={sp.origine ?? ""}><option value="">Toutes</option><option value="caisse">Caisse</option><option value="negoce">Négoce</option></select></div>
        <div className="field"><label htmlFor="f-type">Pièce</label>
          <select id="f-type" name="type" defaultValue={sp.type ?? ""}><option value="">Toutes</option>{(Object.keys(TYPES) as TypeDoc[]).filter((t) => naturesActives(tenant.settings.company).includes(t) || all.some((d) => d.type === t)).map((t) => <option key={t} value={t}>{TYPES[t].label}</option>)}</select></div>
        <div className="field"><label htmlFor="f-cl">Client</label>
          <RechercheAssistee type="client" id="f-cl" name="client" defaultValue={sp.client ?? ""} placeholder="Tous" ariaLabel="Client" /></div>
        <div className="field"><label htmlFor="f-vd">Vendeur</label><select id="f-vd" name="vendeur" defaultValue={sp.vendeur ?? ""}><option value="">Tous</option>{vendeurs.map((v) => <option key={v}>{v}</option>)}</select></div>
        <div className="field"><label htmlFor="f-ca">Caisse</label><select id="f-ca" name="caisse" defaultValue={sp.caisse ?? ""}><option value="">Toutes</option>{caisses.map((v) => <option key={v}>{v}</option>)}</select></div>
        {etabs.length > 1 && <ChoixEtablissements options={etabs} value={etab} />}
        <div className="field"><label htmlFor="f-statut">Statut</label>
          <select id="f-statut" name="statut" defaultValue={sp.statut ?? ""}><option value="">Tous</option>{statuts.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div className="field"><label htmlFor="f-du">Du</label><input id="f-du" type="date" name="du" defaultValue={du} /></div>
        <div className="field"><label htmlFor="f-au">Au</label><input id="f-au" type="date" name="au" defaultValue={au} /></div>
        <div className="field"><label htmlFor="f-q">N° ou article</label><input id="f-q" name="q" defaultValue={sp.q ?? ""} style={{ width: "8rem" }} /></div>
        <Link className="btn" href={`${base}?du=&au=`}>Tout afficher</Link>
      </form>
      <ZoneAjustee>
        <TableauColonnes tableId={tableId} colonnes={colonnes} lignes={lignes} initial={initial} lienCle="numero"
          pied={{ numero: `${rows.length} pièce${rows.length > 1 ? "s" : ""}`, qte: rows.reduce((t, d) => t + qte(d), 0).toLocaleString("fr-FR"), ht: euros(rows.reduce((t, d) => t + signe(d.type) * d.totalHtCents, 0)) }}
          vide="Aucune pièce de vente négoce." />
      </ZoneAjustee>
    </>
  );
}
