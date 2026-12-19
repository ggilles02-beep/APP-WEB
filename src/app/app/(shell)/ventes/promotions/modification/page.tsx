import Promotions from "../page";

/** Gestion › Vente détail › Promotions › Modifier une promotion : toutes les promotions, y compris en cours (GYL 11 déc.). */
export default function ModificationPromotions({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <Promotions searchParams={searchParams} modification />;
}
