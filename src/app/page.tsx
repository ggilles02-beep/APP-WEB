import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { METIERS } from "@/lib/metiers";
import { MENTION_VERSION } from "@/lib/version";
import { Icon } from "@/components/Icon";
import { FourmiEuro } from "@/components/FourmiEuro";
import { MarqueCaisse } from "@/components/MarqueCaisse";
import { Reveal } from "@/components/Reveal";

const ATOUTS = [
  { icon: "caisse", titre: "Une caisse rapide et tactile", texte: "Encaissement en quelques touches, tickets, journées et clôtures." },
  { icon: "horsligne", titre: "Elle continue sans réseau", texte: "Les ventes se poursuivent hors connexion et se synchronisent ensuite." },
  { icon: "stock", titre: "Stock et achats maîtrisés", texte: "Réceptions, inventaires, transferts et réassort au même endroit." },
  { icon: "multi", titre: "Plusieurs établissements", texte: "Magasins, dépôt central et caisses suivis dans un seul espace." },
];
const TUILES = [
  { icon: "caisse", label: "Caisse" }, { icon: "stock", label: "Stock" }, { icon: "gestion", label: "Gestion" },
  { icon: "stats", label: "Statistiques" }, { icon: "data", label: "Data" }, { icon: "prospects", label: "CRM" },
];

export default function Home() {
  return (
    <div className="vit">
      <FourmiEuro className="vit-fond" />
      <header className="vit-head">
        <MarqueCaisse />
        <nav className="vit-nav" aria-label="Accès">
          <Link className="btn" href="/connexion">Se connecter</Link>
          <Link className="btn btn-primary" href="/inscription">Créer mon espace</Link>
        </nav>
      </header>

      <main>
        <section className="vit-hero">
          <div className="vit-hero-txt">
            <span className="vit-pastille">Caisse et gestion en ligne</span>
            <h1>La caisse qui s&apos;adapte à <em>votre métier</em></h1>
            <p>Encaissez, gérez votre stock et suivez vos établissements depuis un seul espace, au comptoir comme en salle.</p>
            <div className="vit-cta">
              <Link className="btn btn-primary btn-lg" href="/inscription">Créer mon espace <ArrowRight size={18} aria-hidden /></Link>
              <Link className="btn btn-lg" href="/connexion">Se connecter</Link>
            </div>
            <ul className="vit-puces"><li>Hors connexion</li><li>Multi-établissements</li><li>Tactile</li></ul>
          </div>
          <div className="vit-visuel" aria-hidden>
            <div className="vit-ecran">
              <div className="vit-ecran-bar"><span /><span /><span /><b>Espace de démonstration</b></div>
              <div className="vit-ecran-corps">
                <div className="vit-tuiles">
                  {TUILES.map((t, i) => <span key={t.label} className="vit-t" style={{ animationDelay: `${i * 90}ms` }}><span className="sq"><Icon name={t.icon} size={22} /></span><i>{t.label}</i></span>)}
                </div>
                <div className="vit-ticket">
                  <b>Ticket</b>
                  <p><span>Article 1</span><span>12,50 €</span></p>
                  <p><span>Article 2</span><span>8,00 €</span></p>
                  <p><span>Article 3</span><span>3,90 €</span></p>
                  <p className="tot"><span>Total</span><span>24,40 €</span></p>
                  <span className="vit-encaisser">Encaisser</span>
                </div>
              </div>
            </div>
            <span className="vit-flotte vit-f1"><Icon name="horsligne" size={16} /> Hors connexion</span>
            <span className="vit-flotte vit-f2"><Icon name="multi" size={16} /> 3 établissements</span>
          </div>
        </section>

        <section className="vit-sect" aria-labelledby="metiers">
          <Reveal><h2 id="metiers">Un espace pour chaque métier</h2><p className="vit-sous">Choisissez le vôtre : les modules s&apos;adaptent, vous réglez le reste ensuite.</p></Reveal>
          <div className="vit-metiers">
            {Object.entries(METIERS).map(([key, m], i) => (
              <Reveal key={key} delay={i * 90}>
                <Link href={`/inscription?metier=${key}`} className="vit-metier" aria-label={`Créer mon espace : ${m.label}`}>
                  <span className="vit-ico"><Icon name={`m-${key}`} size={34} /></span>
                  <b>{m.label}</b>
                  <small>{m.description}</small>
                  <span className="vit-go">Commencer <ArrowRight size={15} aria-hidden /></span>
                </Link>
              </Reveal>
            ))}
          </div>
        </section>

        <section className="vit-sect vit-sect-alt" aria-labelledby="atouts">
          <Reveal><h2 id="atouts">Tout ce qu&apos;il faut pour tenir votre activité</h2></Reveal>
          <div className="vit-atouts">
            {ATOUTS.map((a, i) => (
              <Reveal key={a.titre} delay={i * 80} className="vit-atout">
                <span className="vit-ico sm"><Icon name={a.icon} size={24} /></span>
                <b>{a.titre}</b>
                <p>{a.texte}</p>
              </Reveal>
            ))}
          </div>
        </section>

        <Reveal className="vit-bandeau" as="section">
          <h2>Prêt à ouvrir votre caisse ?</h2>
          <p>Créez votre espace en une minute et essayez avec des articles d&apos;exemple.</p>
          <Link className="btn btn-lg vit-btn-clair" href="/inscription">Créer mon espace <ArrowRight size={18} aria-hidden /></Link>
        </Reveal>
      </main>

      <footer className="vit-pied">
        <MarqueCaisse />
        <span className="vit-pied-liens">
          <Link href="/connexion">Se connecter</Link>
          <Link href="/caisse">Ouvrir la caisse</Link>
          <small>{MENTION_VERSION}</small>
        </span>
      </footer>
    </div>
  );
}
