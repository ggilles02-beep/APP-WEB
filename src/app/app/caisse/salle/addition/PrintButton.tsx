"use client";
export function PrintButton() {
  return <button type="button" className="btn btn-primary no-print" style={{ margin: "1rem auto", display: "block" }} onClick={() => window.print()}>Imprimer</button>;
}
