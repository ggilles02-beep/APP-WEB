"use client";
// Formulaire de critères à application immédiate (GYL 11 déc.) : un changement de liste ou de date applique le filtre
// tout de suite, sans cliquer sur « Filtrer » ; la saisie de texte s'applique après une courte pause.
import { useRef, type FormHTMLAttributes } from "react";
import { useRouter, usePathname } from "next/navigation";

export function FormAuto({ children, ...props }: FormHTMLAttributes<HTMLFormElement>) {
  const router = useRouter();
  const chemin = usePathname();
  const ref = useRef<HTMLFormElement>(null);
  const minuteur = useRef<ReturnType<typeof setTimeout> | null>(null);
  const appliquer = () => {
    const f = ref.current;
    if (!f) return;
    const q = new URLSearchParams();
    for (const [k, v] of new FormData(f).entries()) if (typeof v === "string") q.append(k, v);
    router.replace(`${chemin}?${q.toString()}`, { scroll: false });
  };
  return (
    <form
      {...props}
      ref={ref}
      onSubmit={(e) => { e.preventDefault(); if (minuteur.current) clearTimeout(minuteur.current); appliquer(); }}
      onChange={(e) => {
        const t = e.target as HTMLElement;
        const texte = t instanceof HTMLInputElement && ["text", "search", "number"].includes(t.type);
        if (minuteur.current) clearTimeout(minuteur.current);
        if (texte) minuteur.current = setTimeout(appliquer, 500);
        else appliquer();
      }}
    >
      {children}
    </form>
  );
}
