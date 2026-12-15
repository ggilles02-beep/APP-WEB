import type { Metadata, Viewport } from "next";

// Lien direct du front office : installable comme application (raccourci d'écran d'accueil) qui s'ouvre sur /caisse.
export const metadata: Metadata = { title: "Caisse", manifest: "/caisse/manifest.webmanifest", appleWebApp: { capable: true, title: "Caisse" } };
export const viewport: Viewport = { themeColor: "#0c3558" };

export default function CaisseLayout({ children }: { children: React.ReactNode }) {
  return children;
}
