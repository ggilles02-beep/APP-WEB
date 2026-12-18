import type { Metadata, Viewport } from "next";

// Back office : installable comme application « Rivtek Backoffice ».
export const metadata: Metadata = { title: "Rivtek Backoffice", manifest: "/app/manifest.webmanifest", appleWebApp: { capable: true, title: "Rivtek Backoffice" } };
export const viewport: Viewport = { themeColor: "#0e3a5f" };

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return children;
}
