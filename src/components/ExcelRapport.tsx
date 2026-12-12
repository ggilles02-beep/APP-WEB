"use client";
import { classeurXlsx, type CelluleX } from "@/lib/xlsx";

type Section = { titre: string; colonnes: string[]; num?: number[]; lignes: (string | number)[][]; total?: (string | number)[] };

/** Excel d'un rapport (éditions d'inventaire, prix de revient…) : une feuille par section, nombres et montants typés, feuille « Informations ». */
export function ExcelRapport({ titre, infos, sections }: { titre: string; infos: [string, string][]; sections: Section[] }) {
  const cel = (v: string | number, numerique: boolean): CelluleX => {
    if (typeof v === "number") return v;
    if (!numerique) return v;
    const x = v.replace(/[\s  ]*€$/, "").replace(/[\s  ]/g, "").replace(",", ".");
    return x !== "" && Number.isFinite(Number(x)) ? Number(x) : v;
  };
  const exporter = () => {
    const euro = (s: Section, i: number) => s.lignes.some((l) => typeof l[i] === "string" && /€$/.test(l[i] as string));
    const feuilles = [
      { nom: "Informations", colonnes: [{ titre: "Information" }, { titre: "Valeur" }], lignes: [["Édition", titre] as CelluleX[], ...infos.map(([k, v]) => [k, v] as CelluleX[])] },
      ...sections.map((s) => ({
        nom: s.titre,
        colonnes: s.colonnes.map((c, i) => ({ titre: c, type: s.num?.includes(i) ? (euro(s, i) ? ("euro" as const) : ("decimal" as const)) : ("texte" as const) })),
        lignes: [...s.lignes, ...(s.total ? [s.total] : [])].map((l) => l.map((v, i) => cel(v, Boolean(s.num?.includes(i))))),
      })),
    ];
    const b = classeurXlsx(feuilles);
    const url = URL.createObjectURL(new Blob([b as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const a = document.createElement("a");
    a.href = url; a.download = `${titre.replace(/[^\p{L}\p{N}]+/gu, "-")}.xlsx`; a.click();
    URL.revokeObjectURL(url);
  };
  return <button type="button" className="btn" onClick={exporter}>Excel</button>;
}
