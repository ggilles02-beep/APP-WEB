import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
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

async function updateSettings(mutate: (s: TenantSettings, form: FormData) => void, form: FormData) {
  const { user, tenant } = await requireManager();
  const s = structuredClone(tenant.settings);
  mutate(s, form);
  await db.update(schema.tenants).set({ settings: s }).where(eq(schema.tenants.id, tenant.id));
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: "Paramètres modifiés : paiements, TVA et modules" });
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
    const pays = Object.keys(PAYMENT_LABELS).filter((m) => f.get(`pay_${m}`) === "on");
    s.paymentMethods = pays.length ? pays : ["especes"];
    const rates = String(f.get("vatRates") ?? "")
      .split(/[;\s]+/)
      .map((r) => Math.round(Number(r.replace(",", ".").replace("%", "")) * 100))
      .filter((r) => Number.isFinite(r) && r >= 0 && r <= 10000);
    if (rates.length) s.vatRates = [...new Set(rates)];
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
        <div className="row">
          {Object.entries(PAYMENT_LABELS).map(([k, v]) => (
            <label key={k} className="row" style={{ fontWeight: 400 }}>
              <input type="checkbox" name={`pay_${k}`} defaultChecked={s.paymentMethods.includes(k)} /> {v}
            </label>
          ))}
        </div>

        <h2>TVA et ticket</h2>
        <div className="grid2">
          <div className="field">
            <label>Taux de TVA proposés (séparés par des espaces)</label>
            <input name="vatRates" defaultValue={s.vatRates.map((r) => formatVat(r).replace(" %", "")).join(" ")} />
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
