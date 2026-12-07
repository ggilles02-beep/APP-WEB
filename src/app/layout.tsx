import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Caisse Pro — gestion et encaissement",
  description: "Logiciel de caisse et de gestion en ligne, configurable par métier.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
