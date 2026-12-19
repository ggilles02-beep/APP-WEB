import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { InfosPiece } from "@/lib/infos";
import { devisesActives } from "@/lib/devises";
import { etablissementsFor } from "@/lib/societe";
import { lirePreference } from "@/app/app/preferences-actions";
import type { TenantSettings } from "@/lib/metiers";

/**
 * Champs communs de l'en-tête des pièces (GYL, 9 déc.) : établissement émetteur (back office multi-magasins),
 * numéro (attribué à la validation), commercial, référence interne et devise. À placer dans un bloc .entete.
 */
/** sansEtablissement : la pièce donne elle-même son établissement (transfert : celui du dépôt émetteur). */
export async function EnteteInfos({ tenant, numero, infos, utilisateur, disabled = false, sansEtablissement = false }: { tenant: { id: string; settings: TenantSettings }; numero?: string | null; infos?: InfosPiece | null; utilisateur?: string; disabled?: boolean; sansEtablissement?: boolean }) {
  const [users, pref] = await Promise.all([
    db.query.users.findMany({ where: and(eq(schema.users.tenantId, tenant.id), eq(schema.users.active, true)), columns: { name: true }, orderBy: asc(schema.users.name) }),
    lirePreference("etablissement"),
  ]);
  const { etablissements, depots } = etablissementsFor(tenant.settings);
  const ouverts = etablissements.filter((e) => !e.closed || e.code === infos?.etablissement);
  const etab = infos?.etablissement ?? (ouverts.find((e) => e.code === pref)?.code ?? ouverts[0]?.code ?? "");
  const noms = [...new Set([...users.map((u) => u.name), ...(infos?.commercial ? [infos.commercial] : [])])];
  const com = infos?.commercial ?? (numero ? "" : utilisateur ?? "");
  const dep = (code: string) => depots.filter((d) => d.etablissement === code).map((d) => `${d.code} ${d.name}`).join(", ");
  return (
    <>
      <div className="field field-num"><label htmlFor="info-num">N°</label><input id="info-num" className="info-num" value={numero || "à la validation"} readOnly tabIndex={-1} /></div>
      {ouverts.length > 0 && !sansEtablissement && (
        <div className="field"><label htmlFor="info-etab">Établissement</label>
          <select id="info-etab" name="info_etab" defaultValue={etab} disabled={disabled}>
            {ouverts.map((e) => <option key={e.code} value={e.code} title={dep(e.code) ? `Dépôt(s) : ${dep(e.code)}` : undefined}>{e.code} · {e.name}</option>)}
          </select>
        </div>
      )}
      <div className="field"><label htmlFor="info-com">Commercial</label>
        <select id="info-com" name="info_commercial" defaultValue={com} disabled={disabled}><option value="">—</option>{noms.map((n) => <option key={n} value={n}>{n}</option>)}</select>
      </div>
      <div className="field"><label htmlFor="info-ref">Réf. interne</label><input id="info-ref" name="info_ref" className="info-ref" defaultValue={infos?.refInterne ?? ""} disabled={disabled} maxLength={60} /></div>
      <div className="field"><label htmlFor="info-dev">Devise</label>
        <select id="info-dev" name="info_devise" defaultValue={infos?.devise ?? "EUR"} disabled={disabled}>{[...devisesActives(tenant.settings), ...(infos?.devise && !devisesActives(tenant.settings).some(([c]) => c === infos.devise) ? [[infos.devise, infos.devise] as [string, string]] : [])].map(([c, l]) => <option key={c} value={c} title={l}>{c}</option>)}</select>
      </div>
    </>
  );
}
