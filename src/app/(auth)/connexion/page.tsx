import type { Metadata } from "next";
import { Suspense } from "react";
import { Formulaire } from "./Formulaire";

// Titre de fenêtre selon l'application ouverte (GYL 19 déc.) : Encaissement pour la caisse, Gestion commerciale sinon.
export async function generateMetadata({ searchParams }: { searchParams: Promise<{ suite?: string }> }): Promise<Metadata> {
  const suite = (await searchParams).suite ?? "";
  return { title: /^\/(app\/)?caisse/.test(suite) ? "Rivtek Gestion — Encaissement" : "Rivtek Gestion — Gestion commerciale" };
}

export default function LoginPage() {
  return <Suspense><Formulaire /></Suspense>;
}
