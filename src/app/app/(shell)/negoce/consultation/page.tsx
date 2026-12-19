import { DocsListe } from "../DocsListe";

export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <DocsListe mode="consultation" searchParams={searchParams} />;
}
