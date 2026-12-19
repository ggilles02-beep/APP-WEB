"use client";

/** Case « tout cocher » des transferts facturables. */
export function CaseTout({ form }: { form: string }) {
  return <input type="checkbox" aria-label="Tout cocher" onChange={(e) => { document.getElementById(form)?.querySelectorAll<HTMLInputElement>("input[name=t]").forEach((x) => { x.checked = e.target.checked; }); }} />;
}
