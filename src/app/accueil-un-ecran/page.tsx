import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { METIERS } from "@/lib/metiers";
import { MENTION_VERSION } from "@/lib/version";
import { Icon } from "@/components/Icon";
import { FourmiEuro } from "@/components/FourmiEuro";
import { MarqueCaisse } from "@/components/MarqueCaisse";

export const metadata = { title: "Caisse Pro — gestion et encaissement" };

const ATOUTS = [
  { icon: "caisse", titre: "Encaissement rapide et tactile" },
  { icon: "horsligne", titre: "Continue sans réseau" },
  { icon: "stock", titre: "Stock et achats maîtrisés" },
  { icon: "multi", titre: "Plusieurs établissements" },
];
const FONCTIONS = ["Hors connexion", "Tactile", "Multi-établissements", "Multi-dépôts et transferts", "CRM", "Achats et négoce", "Stock et inventaires", "Tables et planning", "Statistiques", "Droits par profil", "NF525 en préparation"];
const TUILES = [
  { icon: "caisse", label: "Caisse" }, { icon: "stock", label: "Stock" }, { icon: "gestion", label: "Gestion" },
  { icon: "stats", label: "Statistiques" }, { icon: "data", label: "Data" }, { icon: "prospects", label: "CRM" },
];

export default function AccueilUnEcran() {
  return (
    <div className="vit vu">
      <header className="vu-head"><MarqueCaisse /></header>
      <main className="vu-main">
        <section className="vu-gauche">
          <span className="vit-pastille">Gestion et encaissement en ligne</span>
          <h1>Le logiciel de gestion et d&apos;encaissement qui s&apos;adapte à <em>votre métier</em></h1>
          <p>Encaissez, achetez, gérez votre stock et suivez vos établissements depuis un seul espace.</p>
          <ul className="vu-puces">
            {FONCTIONS.map((f) => <li key={f}>{f}</li>)}
          </ul>
          <div className="vu-metiers">
            {Object.entries(METIERS).map(([key, m]) => (
              <Link key={key} href={`/inscription?metier=${key}`} className="vu-metier" aria-label={`Créer mon espace : ${m.label}`}>
                <span className="vit-ico sm"><Icon name={`m-${key}`} size={26} /></span>
                <b>{m.label}</b>
                <small>{m.description}</small>
              </Link>
            ))}
          </div>
          <div className="vit-cta">
            <Link className="btn btn-lg btn-primary" href="/inscription">Créer mon espace <ArrowRight size={18} aria-hidden /></Link>
            <Link className="btn btn-lg" href="/connexion">Se connecter</Link>
          </div>
        </section>
        <section className="vu-droite" aria-hidden>
          <div className="vit-visuel vu-visuel">
            <div className="vit-ecran">
              <div className="vit-ecran-bar"><span /><span /><span /><b>Espace de démonstration</b></div>
              <div className="vit-ecran-corps">
                <div className="vit-tuiles">
                  {TUILES.map((t, i) => <span key={t.label} className="vit-t" style={{ animationDelay: `${i * 90}ms` }}><span className="sq"><Icon name={t.icon} size={20} /></span><i>{t.label}</i></span>)}
                </div>
                <div className="vit-ticket">
                  <b>Ticket</b>
                  <p><span>Article 1</span><span>12,50 €</span></p>
                  <p><span>Article 2</span><span>8,00 €</span></p>
                  <p className="tot"><span>Total</span><span>20,50 €</span></p>
                  <span className="vit-encaisser">Encaisser</span>
                </div>
              </div>
            </div>
            <FourmiEuro className="vit-fourmi vu-fourmi" />
            <span className="vit-flotte vu-f1"><Icon name="horsligne" size={16} /> Hors connexion</span>
          </div>
        </section>
      </main>
      <ul className="vu-atouts">
        {ATOUTS.map((a) => (
          <li key={a.titre}><span className="vit-ico sm"><Icon name={a.icon} size={20} /></span><b>{a.titre}</b></li>
        ))}
      </ul>
      <footer className="vu-pied">
        <small>{MENTION_VERSION}</small>
        <Link href="/caisse">Ouvrir la caisse</Link>
      </footer>
    </div>
  );
}
