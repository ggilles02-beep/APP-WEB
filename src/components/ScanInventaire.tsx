"use client";

import { useState } from "react";

type Ligne = { id: string; codes: string[]; name: string };
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/**
 * Comptage au scan ou à la saisie d'un code (GYL 12 déc.) : le code (article, code-barres, code fournisseur) retrouve la ligne de l'inventaire
 * et ajoute 1 au compté ; un scan répété incrémente. Un code absent de l'inventaire est signalé.
 */
export function ScanInventaire({ lignes }: { lignes: Ligne[] }) {
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; txt: string } | null>(null);
  const valider = () => {
    const v = norm(code);
    if (!v) return;
    const l = lignes.find((x) => x.codes.some((c) => norm(c) === v));
    if (!l) { setMsg({ ok: false, txt: `« ${code} » : article absent de cet inventaire` }); setCode(""); return; }
    const champ = document.querySelector<HTMLInputElement>(`input[name="c_${l.id}"]`);
    if (!champ) { setMsg({ ok: false, txt: `${l.name} : comptage impossible` }); setCode(""); return; }
    const n = (Number(champ.value.replace(",", ".")) || 0) + 1;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    set?.call(champ, String(n).replace(".", ","));
    champ.dispatchEvent(new Event("input", { bubbles: true }));
    champ.closest("tr")?.scrollIntoView({ block: "center" });
    champ.closest("tr")?.animate([{ background: "#fef08a" }, { background: "transparent" }], { duration: 900 });
    setMsg({ ok: true, txt: `${l.name} : ${String(n).replace(".", ",")}` });
    setCode("");
  };
  return (
    <div className="row" style={{ alignItems: "center", marginBottom: ".4rem" }}>
      <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Scanner ou saisir un code article" aria-label="Scanner un code" autoComplete="off" style={{ width: "22rem", maxWidth: "100%" }}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); valider(); } }} />
      {msg && <span className={msg.ok ? "ok" : "error"} style={{ margin: 0 }}>{msg.txt}</span>}
    </div>
  );
}
