import type { CustomField } from "./metiers";

export function readCustomFields(fields: CustomField[], form: FormData) {
  const attrs: Record<string, unknown> = {};
  for (const f of fields) {
    const raw = form.get(`attr_${f.key}`);
    if (f.type === "boolean") attrs[f.key] = raw === "on";
    else if (raw !== null && String(raw).trim() !== "") {
      attrs[f.key] = f.type === "number" ? Number(String(raw).replace(",", ".")) : String(raw).trim();
    }
  }
  return attrs;
}
