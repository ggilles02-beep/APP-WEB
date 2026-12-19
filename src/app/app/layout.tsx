import type { Metadata, Viewport } from "next";

// Back office : installable comme application « Rivtek Gestion commerciale » ; titre de fenêtre « Rivtek Gestion — Gestion commerciale » (GYL 19 déc.).
export const metadata: Metadata = { title: "Rivtek Gestion — Gestion commerciale", manifest: "/app/manifest.webmanifest", appleWebApp: { capable: true, title: "Rivtek Gestion commerciale" } };
export const viewport: Viewport = { themeColor: "#0e3a5f" };

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return children;
}
