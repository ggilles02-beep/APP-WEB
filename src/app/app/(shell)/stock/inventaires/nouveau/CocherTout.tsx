"use client";

/** Coche ou décoche toutes les lignes de la sélection d'articles. */
export function CocherTout() {
  const tous = (v: boolean) => document.querySelectorAll<HTMLInputElement>("table.inv-sel input[name=ids]").forEach((c) => { c.checked = v; });
  return (
    <>
      <button type="button" className="btn btn-sm" onClick={() => tous(true)}>Tout cocher</button>
      <button type="button" className="btn btn-sm" onClick={() => tous(false)}>Tout décocher</button>
    </>
  );
}
