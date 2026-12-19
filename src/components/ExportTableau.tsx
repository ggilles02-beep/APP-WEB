"use client";
import { classeurXlsx, type CelluleX } from "@/lib/xlsx";

/** Boutons Excel et Imprimer pour un tableau déjà affiché (lu dans la page : en-têtes, lignes, pied), avec les filtres de l'adresse en 2e feuille. */
export function ExportTableau({ cible, titre }: { cible: string; titre: string }) {
  const excel = () => {
    const t0 = document.getElementById(cible);
    if (!t0) return;
    // Le numéro de ligne reste à l'écran : jamais dans l'Excel.
    const t = t0.cloneNode(true) as HTMLElement;
    t.querySelectorAll(".n-ligne, .tb-ind").forEach((x) => x.remove());
    const nombre = (v: string): CelluleX => {
      const x = v.replace(/[\s  ]*(€|%|j)$/, "");
      return x !== "" && /^[+-]?[\d\s  ]+(,\d+)?$/.test(x) ? Number(x.replace(/[\s  +]/g, "").replace(",", ".")) : v;
    };
    const texte = (c: Element) => {
      const i = c.querySelector("input,select") as HTMLInputElement | null;
      return (i ? i.value : c.textContent ?? "").replace(/\s+/g, " ").trim();
    };
    const lignesDe = (sel: string) => [...t.querySelectorAll(sel)].map((tr) => [...tr.children].map(texte));
    const tete = lignesDe("thead tr")[0] ?? [];
    const corps = [...lignesDe("tbody tr"), ...lignesDe("tfoot tr")].filter((l) => l.length === tete.length);
    const num = tete.map((_, i) => corps.some((l) => typeof nombre(l[i]) === "number") && corps.filter((l) => l[i] !== "").every((l) => typeof nombre(l[i]) === "number" || l[i] === "—"));
    const vide = (v: string) => v === "—";
    const cols = tete.map((h, i) => ({ titre: h, type: num[i] ? (corps.some((l) => /€$/.test(l[i])) ? ("euro" as const) : ("decimal" as const)) : ("texte" as const) })).filter((c) => c.titre !== "" && c.titre !== "⊞");
    const garde = tete.map((h) => h !== "" && h !== "⊞");
    const b = classeurXlsx([
      { nom: titre, colonnes: cols, lignes: corps.map((l) => l.filter((_, i) => garde[i]).map((v, j) => (vide(v) ? null : num[tete.indexOf(cols[j].titre)] ? nombre(v) : v))) },
      { nom: "Filtres", colonnes: [{ titre: "Filtre" }, { titre: "Valeur" }], lignes: [...new URLSearchParams(window.location.search).entries()].map(([k, v]) => [k, v] as CelluleX[]).concat([["Édité le", new Date().toLocaleString("fr-FR")]]) },
    ]);
    const url = URL.createObjectURL(new Blob([b as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const a = document.createElement("a");
    a.href = url; a.download = `${cible}-${new Date().toISOString().slice(0, 10)}.xlsx`; a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="row" style={{ justifyContent: "flex-end", gap: ".4rem", marginBottom: ".3rem" }}>
      <button type="button" className="btn" onClick={excel}>Excel</button>
      <button type="button" className="btn" onClick={() => window.print()}>Imprimer</button>
    </div>
  );
}
