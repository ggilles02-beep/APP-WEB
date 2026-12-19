import { Banknote, BarChart3, ClipboardList, Gift, Inbox, Lock, PackageSearch, Play, Receipt, RotateCcw, Wallet } from "lucide-react";
import type { PosFunctionKey } from "@/lib/metiers";

/** Icônes des boutons de fonction du bas de l'écran de caisse (caisse et aperçu du paramétrage). */
export const FUNC_ICONS: Record<PosFunctionKey, React.ReactNode> = {
  reglements: <Wallet size={18} />, cloture: <Lock size={18} />, dernier: <Receipt size={18} />, offrir: <Gift size={18} />,
  journal: <ClipboardList size={18} />, tableau: <BarChart3 size={18} />, annuler: <RotateCcw size={18} />, attente: <Play size={18} />, tiroir: <Inbox size={18} />, operations: <Banknote size={18} />, flash: <PackageSearch size={18} />,
};
