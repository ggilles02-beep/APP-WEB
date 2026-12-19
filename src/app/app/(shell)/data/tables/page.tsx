import { redirect } from "next/navigation";

/** Les tables de la base se consultent dans Administration (GYL 12 déc.) : ancienne adresse conservée. */
export default async function AncienneAdresseTables({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const q = new URLSearchParams(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string")).toString();
  redirect(`/app/parametres/tables${q ? `?${q}` : ""}`);
}
