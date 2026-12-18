import Link from "next/link";
import { revalidatePath } from "next/cache";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import {
  ACTIVITES,
  METIERS,
  MODULES,
  PAYMENT_LABELS,
  PRODUCT_TYPES,
  formatVat,
  type CustomField,
  type ModuleKey,
  type ProductType,
  type TenantSettings,
} from "@/lib/metiers";
import { logEvent } from "@/lib/events";
import { tauxProposes, tvaDossier } from "@/lib/tva";

async function updateSettings(mutate: (s: TenantSettings, form: FormData) => void, form: FormData) {
  const { user, tenant } = await requireManager();
  const s = structuredClone(tenant.settings);
  mutate(s, form);
  const avant = tvaDossier(tenant.settings), apres = tvaDossier(s);
  await db.transaction(async (tx) => {
    await tx.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
    if (avant !== apres) {
      // Les articles qui n'avaient pas le taux du dossier gardent le leur (marqués) ; tous les autres prennent le nouveau taux.
      await tx.execute(sql`update products set profile = coalesce(profile, '{}'::jsonb) || '{"tvaPropre": true}'::jsonb where tenant_id = ${tenant.id} and vat_rate <> ${avant} and coalesce(profile ->> 'tvaPropre', '') <> 'true'`);
      await tx.execute(sql`update products set vat_rate = ${apres} where tenant_id = ${tenant.id} and coalesce(profile ->> 'tvaPropre', '') <> 'true'`);
    }
  });
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: avant !== apres ? `Paramètres modifiés : TVA du dossier ${avant / 100} % vers ${apres / 100} %` : "Paramètres modifiés : paiements, TVA et modules" });
  revalidatePath("/app", "layout");
}

async function saveGeneral(form: FormData) {
  "use server";
  await updateSettings((s, f) => {
    for (const k of Object.keys(MODULES) as ModuleKey[]) s.modules[k] = f.get(`mod_${k}`) === "on";
    if (f.has("activite")) s.activite = String(f.get("activite"));
    s.company = { ...(s.company ?? {}), affichageCompact: f.get("compactDefaut") === "on", encaissementBackOffice: f.get("encaissementBO") === "on", etiquettesReception: f.get("etqReception") === "on" };
    const types = (Object.keys(PRODUCT_TYPES) as ProductType[]).filter((t) => f.get(`type_${t}`) === "on");
    s.productTypes = types.length ? types : ["produit"];
    const rates = tauxProposes(s).filter((r) => f.get(`vr_${r}`) === "on");
    const choisi = Number(f.get("vatDefault"));
    if (rates.length) {
      const dossier = rates.includes(choisi) ? choisi : rates.includes(tvaDossier(s)) ? tvaDossier(s) : rates[0];
      s.vatRates = rates.sort((a, b) => b - a);
      s.vatDefault = dossier;
    }
    s.ticketHeader = String(f.get("ticketHeader") ?? "");
    s.ticketFooter = String(f.get("ticketFooter") ?? "");
  }, form);
}

async function addField(form: FormData) {
  "use server";
  await updateSettings((s, f) => {
    const label = String(f.get("label") ?? "").trim();
    if (!label) return;
    const target = f.get("target") === "customer" ? s.customerFields : s.productFields;
    const key = label
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "");
    if (!key || target.some((x) => x.key === key)) return;
    const type = String(f.get("type")) as CustomField["type"];
    const field: CustomField = { key, label, type };
    if (type === "select") {
      field.options = String(f.get("options") ?? "").split(/[,;/]/).map((o) => o.trim()).filter(Boolean);
    }
    target.push(field);
  }, form);
}

async function removeField(form: FormData) {
  "use server";
  await updateSettings((s, f) => {
    const key = String(f.get("key"));
    if (f.get("target") === "customer") s.customerFields = s.customerFields.filter((x) => x.key !== key);
    else s.productFields = s.productFields.filter((x) => x.key !== key);
  }, form);
}

const FIELD_TYPES: Record<CustomField["type"], string> = {
  text: "Texte",
  number: "Nombre",
  select: "Liste de choix",
  boolean: "Oui / Non",
};

function FieldsEditor({ title, target, fields }: { title: string; target: "product" | "customer"; fields: CustomField[] }) {
  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>{title}</h2>
      <table className="list" style={{ marginBottom: "1rem" }}>
        <tbody>
          {fields.map((f) => (
            <tr key={f.key}>
              <td>{f.label}</td>
              <td className="muted">{FIELD_TYPES[f.type]}{f.options ? ` : ${f.options.join(", ")}` : ""}</td>
              <td className="num">
                <form action={removeField}>
                  <input type="hidden" name="target" value={target} />
                  <input type="hidden" name="key" value={f.key} />
                  <button className="btn btn-danger">Retirer</button>
                </form>
              </td>
            </tr>
          ))}
          {!fields.length && <tr><td className="muted">Aucun champ personnalisé.</td></tr>}
        </tbody>
      </table>
      <form action={addField} className="row">
        <input type="hidden" name="target" value={target} />
        <input name="label" placeholder="Nom du champ (ex. Matière)" style={{ flex: 2 }} />
        <select name="type" style={{ flex: 1 }}>
          {Object.entries(FIELD_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input name="options" placeholder="Choix (si liste) : a, b, c" style={{ flex: 2 }} />
        <button className="btn">Ajouter</button>
      </form>
    </div>
  );
}

export default async function ParametresPage() {
  const { tenant } = await requireManager();
  const s = tenant.settings;
  const dossier = tvaDossier(s);
  const suivent = Number((await db.execute(sql`select count(*)::int as n from products where tenant_id = ${tenant.id} and coalesce(profile ->> 'tvaPropre', '') <> 'true'`)).rows[0]?.n ?? 0);
  const propres = Number((await db.execute(sql`select count(*)::int as n from products where tenant_id = ${tenant.id} and coalesce(profile ->> 'tvaPropre', '') = 'true'`)).rows[0]?.n ?? 0);
  return (
    <>
      <h1>Paramètres</h1>

      <form action={saveGeneral} className="card" style={{ marginBottom: "1.5rem" }}>
        <h2 style={{ marginTop: 0 }}>Activité et modules</h2>
        {(ACTIVITES[tenant.metier] ?? []).length > 0 && (
          <div className="field" style={{ maxWidth: 320 }}>
            <label htmlFor="activite">Activité</label>
            <select id="activite" name="activite" defaultValue={s.activite ?? ""}>
              <option value="">—</option>
              {ACTIVITES[tenant.metier].map((a) => <option key={a.key} value={a.key}>{a.label}</option>)}
            </select>
          </div>
        )}
        {(Object.keys(MODULES) as ModuleKey[]).map((k) => (
          <label key={k} className="row" style={{ fontWeight: 400, marginBottom: ".4rem" }}>
            <input type="checkbox" name={`mod_${k}`} defaultChecked={s.modules[k]} />
            <b>{MODULES[k].label}</b> <span className="muted">— {MODULES[k].description}</span>
          </label>
        ))}

        <label className="row" style={{ fontWeight: 400, margin: ".6rem 0" }}>
          <input type="checkbox" name="compactDefaut" defaultChecked={s.company?.affichageCompact !== false} />
          <b>Affichage compact par défaut</b> <span className="muted">— formulaires serrés sur ordinateur (libellés à gauche) ; chaque utilisateur peut changer avec le bouton près de son nom.</span>
        </label>

        <label className="row" style={{ fontWeight: 400, margin: ".6rem 0" }}>
          <input type="checkbox" name="encaissementBO" defaultChecked={s.company?.encaissementBackOffice === true} />
          <b>Afficher le module Encaissement dans le back office (test)</b> <span className="muted">— la vente se fera dans le front office installé sur les caisses ; cochez pour tester l&apos;écran de vente d&apos;ici en attendant.</span>
        </label>

        <label className="row" style={{ fontWeight: 400, margin: ".6rem 0" }}>
          <input type="checkbox" name="etqReception" defaultChecked={s.company?.etiquettesReception !== false} />
          <b>Générer les étiquettes des articles à chaque réception</b>
        </label>

        <h2>Types d&apos;articles</h2>
        <div className="row">
          {(Object.keys(PRODUCT_TYPES) as ProductType[]).map((t) => (
            <label key={t} className="row" style={{ fontWeight: 400 }}>
              <input type="checkbox" name={`type_${t}`} defaultChecked={s.productTypes.includes(t)} /> {PRODUCT_TYPES[t]}
            </label>
          ))}
        </div>

        <h2>Moyens de paiement</h2>
        <p className="row"><Link href="/app/parametres/modes-paiement">Modes de paiement</Link><Link href="/app/parametres/operations-caisse">Opérations de caisse</Link></p>

        <h2>TVA et ticket</h2>
        <div className="grid2">
          <div className="field tva-bloc">
            <label>Taux de TVA</label>
            <table className="tva-table">
              <thead><tr><th></th>{tauxProposes(s).map((r) => <th key={r}>{formatVat(r)}</th>)}</tr></thead>
              <tbody>
                <tr><th>Disponible</th>{tauxProposes(s).map((r) => <td key={r}><input type="checkbox" name={`vr_${r}`} defaultChecked={s.vatRates.includes(r)} aria-label={`Taux ${formatVat(r)} disponible`} /></td>)}</tr>
                <tr><th>TVA du dossier</th>{tauxProposes(s).map((r) => <td key={r}><input type="radio" name="vatDefault" value={r} defaultChecked={r === dossier} aria-label={`TVA du dossier ${formatVat(r)}`} /></td>)}</tr>
              </tbody>
            </table>
            <small className="muted">{suivent} article(s) suivent la TVA du dossier ; {propres} article(s) ont un taux propre.</small>
          </div>
          <div className="field">
            <label>En-tête du ticket</label>
            <input name="ticketHeader" defaultValue={s.ticketHeader} />
          </div>
          <div className="field">
            <label>Pied du ticket</label>
            <input name="ticketFooter" defaultValue={s.ticketFooter} />
          </div>
        </div>
        <button className="btn btn-primary">Enregistrer</button>
      </form>

      <div className="grid2" style={{ gap: "1.5rem", alignItems: "start" }}>
        <FieldsEditor title="Champs personnalisés des articles" target="product" fields={s.productFields} />
        <FieldsEditor title="Champs personnalisés des clients" target="customer" fields={s.customerFields} />
      </div>
    </>
  );
}
