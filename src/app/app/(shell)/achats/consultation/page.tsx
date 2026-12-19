import { PiecesListe } from "../PiecesListe";

export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <PiecesListe mode="consultation" searchParams={searchParams} />;
}
