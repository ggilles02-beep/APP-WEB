"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/** Case « tout cocher » de la sélection d'articles ; à l'envoi, les cases cochées deviennent ?ids=a,b,c. */
export function CocherTout({ form }: { form: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const router = useRouter();
  useEffect(() => {
    const f = document.getElementById(form) as HTMLFormElement | null;
    if (!f) return;
    const cases = () => [...f.querySelectorAll<HTMLInputElement>("input[name=sel]")];
    const maj = () => { const c = cases(), n = c.filter((x) => x.checked).length; if (ref.current) { ref.current.checked = n > 0 && n === c.length; ref.current.indeterminate = n > 0 && n < c.length; } const b = f.querySelector<HTMLButtonElement>("button[name=go]"); if (b) b.disabled = n === 0; const s = f.querySelector<HTMLElement>("[data-compte]"); if (s) s.textContent = n ? `${n} sélectionné(s)` : ""; };
    const envoi = (e: Event) => {
      e.preventDefault();
      const ids = cases().filter((x) => x.checked).map((x) => x.value);
      if (!ids.length) return;
      const p = new URLSearchParams();
      for (const k of ["type", "vue", "q", "famille", "fournisseur"]) { const v = (f.elements.namedItem(k) as HTMLInputElement | null)?.value; if (v) p.set(k, v); }
      p.set("ids", ids.join(","));
      router.push(`/app/achats/traitements?${p.toString()}`);
    };
    f.addEventListener("change", maj); f.addEventListener("submit", envoi); maj();
    return () => { f.removeEventListener("change", maj); f.removeEventListener("submit", envoi); };
  }, [form, router]);
  return <input ref={ref} type="checkbox" aria-label="Tout cocher" onChange={(e) => { const f = document.getElementById(form); f?.querySelectorAll<HTMLInputElement>("input[name=sel]").forEach((x) => { x.checked = e.target.checked; }); f?.dispatchEvent(new Event("change", { bubbles: true })); }} />;
}
