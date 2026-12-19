import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Rivtek Gestion — gestion et encaissement",
  description: "Logiciel de gestion et d'encaissement en ligne, configurable par métier.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <head>
        {/* Page affichée dans une fenêtre de fiche : sans menu ni barres (avant le premier affichage). */}
        <script dangerouslySetInnerHTML={{ __html: "if(window.self!==window.top){document.documentElement.classList.add('in-frame');document.addEventListener('DOMContentLoaded',function(){var s=document.querySelector('.shell');if(s)s.classList.add('compact')})}" }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
