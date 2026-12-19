import type { Metadata } from "next";
import "./globals.css";
import { FUSEAU } from "@/lib/fuseau";

// Pages calculées à la demande : data-fuseau vient du poste où tourne le serveur, pas de la machine qui construit le logiciel.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Rivtek Gestion — gestion et encaissement",
  description: "Logiciel de gestion et d'encaissement en ligne, configurable par métier.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" data-fuseau={FUSEAU} suppressHydrationWarning>
      <head>
        {/* Page affichée dans une fenêtre de fiche : sans menu ni barres (avant le premier affichage). */}
        <script dangerouslySetInnerHTML={{ __html: "if(window.self!==window.top){document.documentElement.classList.add('in-frame');document.addEventListener('DOMContentLoaded',function(){var s=document.querySelector('.shell');if(s)s.classList.add('compact')})}" }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
