import type { Metadata, Viewport } from "next";

// Lien direct du front office : installable comme application (raccourci d'écran d'accueil) qui s'ouvre sur /caisse.
export const metadata: Metadata = { title: "Rivtek Gestion — Encaissement", manifest: "/caisse/manifest.webmanifest", appleWebApp: { capable: true, title: "Rivtek Front Office" } };
export const viewport: Viewport = { themeColor: "#0e3a5f" };

export default function CaisseLayout({ children }: { children: React.ReactNode }) {
  return children;
}
