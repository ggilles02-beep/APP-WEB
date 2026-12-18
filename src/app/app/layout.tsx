import type { Metadata, Viewport } from "next";

// Back office : installable comme application « Rivtek Back Office ».
export const metadata: Metadata = { title: "Rivtek Back Office", manifest: "/app/manifest.webmanifest", appleWebApp: { capable: true, title: "Rivtek Back Office" } };
export const viewport: Viewport = { themeColor: "#0e3a5f" };

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return children;
}
