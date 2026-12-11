import Link from "next/link";

/** Formulaire de filtre par période (paramètres du, au, q). */
export function PeriodFilter({
  base,
  from,
  to,
  search,
  searchLabel,
  children,
}: {
  base: string;
  from: string;
  to: string;
  search?: string;
  searchLabel?: string;
  children?: React.ReactNode;
}) {
  return (
    <form className="card row filtres" style={{ marginBottom: ".5rem", alignItems: "flex-end" }}>
      <div><label>Du</label><input type="date" name="du" defaultValue={from} /></div>
      <div><label>Au</label><input type="date" name="au" defaultValue={to} /></div>
      {searchLabel && (
        <div style={{ flex: 1, minWidth: 180 }}>
          <label>{searchLabel}</label>
          <input name="q" defaultValue={search} placeholder="Rechercher…" />
        </div>
      )}
      {children}
      <button className="btn btn-primary">Afficher</button>
      <Link className="btn" href={base}>Aujourd&apos;hui</Link>
    </form>
  );
}
