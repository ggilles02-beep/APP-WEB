"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Recharge les données de la page à intervalle régulier (listes « en direct »). */
export function Rafraichir({ secondes = 20 }: { secondes?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = window.setInterval(() => router.refresh(), secondes * 1000);
    return () => window.clearInterval(t);
  }, [router, secondes]);
  return null;
}
