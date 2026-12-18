import {
  Armchair, CalendarClock, Database, Upload, HardDriveDownload, PieChart,
  ArrowLeftRight, BadgeEuro, BarChart3, Boxes, CalendarDays, ChartLine, ClipboardList, Coins, CreditCard, FileDown,
  FileText, Gift, Home, LayoutDashboard, ListOrdered, type LucideIcon, Monitor, Package, PackageSearch, Pencil,
  Percent, Plus, Printer, Receipt, RotateCcw, ScrollText, Search, Settings, ShoppingBag, Store, Tag, Target, TrendingDown,
  UserCog, UserRound, Users, Wallet, Lock, SlidersHorizontal, Contact, Banknote, Truck, UtensilsCrossed, Scissors, WifiOff, Building2, Sparkles, ShieldCheck, KeyRound, Wrench, ArchiveRestore, CalendarCheck,
} from "lucide-react";

// Jeu d'icônes unique pour toute l'application (traits fins, même style partout).
const ICONS: Record<string, LucideIcon> = {
  livraison: Truck, home: Home, caisse: CreditCard, ticket: Receipt, search: Search, lignes: ListOrdered, annuler: RotateCcw,
  client: UserRound, clients: Users, vendeur: UserCog, editer: Pencil, articles: Package, reglements: Wallet,
  modifier: ArrowLeftRight, journee: CalendarDays, cloture: Lock, tarifs: Tag, editions: Printer, export: FileDown,
  gestion: BarChart3, dashboard: LayoutDashboard, ventes: ChartLine, stock: Boxes, mouvements: ArrowLeftRight,
  valorisation: BadgeEuro, fiche: PackageSearch, nouveau: Plus, prospects: Target, achats: ShoppingBag, fidelite: Gift,
  collaborateurs: Contact, parametres: Settings, etablissement: Store, postes: Monitor, especes: Coins,
  demarque: TrendingDown, modele: ScrollText, general: SlidersHorizontal, liste: ClipboardList, document: FileText,
  remise: Percent, billet: Banknote, salle: Armchair, planning: CalendarClock, data: Database, import: Upload, sauvegarde: HardDriveDownload, stats: PieChart,
  "m-detail": Store, "m-restauration": UtensilsCrossed, "m-services": Scissors, horsligne: WifiOff, multi: Building2, magie: Sparkles,
  integrite: ShieldCheck, securite: KeyRound, maintenance: Wrench, restauration: ArchiveRestore, periode: CalendarCheck,
};

export function Icon({ name, size = 18, className }: { name: string; size?: number; className?: string }) {
  const C = ICONS[name] ?? FileText;
  return <C size={size} strokeWidth={1.9} className={className} aria-hidden />;
}
