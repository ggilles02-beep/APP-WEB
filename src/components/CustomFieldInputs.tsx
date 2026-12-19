import type { CustomField } from "@/lib/metiers";

/** Affiche les champs personnalisés définis par le profil métier. */
export function CustomFieldInputs({
  fields,
  values,
}: {
  fields: CustomField[];
  values: Record<string, unknown>;
}) {
  if (!fields.length) return null;
  return (
    <div className="grid2">
      {fields.map((f) => {
        const name = `attr_${f.key}`;
        const v = values[f.key];
        return (
          <div className="field" key={f.key}>
            <label htmlFor={name}>{f.label}</label>
            {f.type === "select" ? (
              <select id={name} name={name} defaultValue={v ? String(v) : ""}>
                <option value="">—</option>
                {f.options?.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            ) : f.type === "boolean" ? (
              <input id={name} name={name} type="checkbox" defaultChecked={Boolean(v)} />
            ) : (
              <input
                id={name}
                name={name}
                type={f.type === "number" ? "number" : "text"}
                step="any"
                defaultValue={v === undefined ? "" : String(v)}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
