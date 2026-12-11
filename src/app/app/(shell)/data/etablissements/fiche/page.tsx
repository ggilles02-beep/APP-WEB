import Link from "next/link";
import { notFound } from "next/navigation";
import { requireManager } from "@/lib/auth";
import { caissesFor } from "@/lib/metiers";
import { etablissementDeCaisse } from "@/lib/depots-caisse";
import { etablissementsFor, listesFor } from "@/lib/societe";
import { EtablissementForm } from "./EtablissementForm";
import { saveEtablissement } from "../actions";

/** Fiche établissement (même présentation que la fiche client) : identité, adresse, communication, dépôts. */
export default async function FicheEtablissement({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { tenant } = await requireManager();
  const sp = await searchParams;
  const { etablissements, depots } = etablissementsFor(tenant.settings);
  const e = sp.code ? etablissements.find((x) => x.code === sp.code) : undefined;
  if (sp.code && !e) notFound();
  const max = Math.max(0, ...etablissements.map((x) => (/^E\d+$/.test(x.code) ? Number(x.code.slice(1)) : 0)));
  const caisses = e ? caissesFor(tenant.settings).filter((c) => etablissementDeCaisse(tenant.settings, c) === e.code) : [];
  return (
    <>
      <div className="row">
        <h1>{e ? e.name : "Nouvel établissement"}{e && <small className="muted cf-h-code"> {e.code}</small>}</h1>
        {e?.closed && <span className="badge" style={{ background: "#fee2e2", color: "#991b1b" }}>Fermé</span>}
        <span className="spacer" />
        <Link className="btn hors-fenetre" href="/app/data/etablissements">← Fichier des établissements</Link>
      </div>
      {sp.ok && <p className="ok">✅ {sp.ok}</p>}
      <div className="cf-page">
        <EtablissementForm
          key={JSON.stringify([e ?? null, e ? depots.filter((d) => d.etablissement === e.code) : []])}
          e={e ?? null}
          depots={e ? depots.filter((d) => d.etablissement === e.code) : []}
          listes={listesFor(tenant.settings)}
          nextCode={"E" + String(max + 1).padStart(2, "0")}
          caisses={caisses.map((c) => c.label)}
          action={saveEtablissement}
        />
      </div>
    </>
  );
}
