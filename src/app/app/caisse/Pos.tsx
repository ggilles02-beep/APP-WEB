"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { createSale } from "./actions";
import { euros, parseEuros } from "@/lib/money";
import { PAYMENT_LABELS, type TenantSettings } from "@/lib/metiers";

type Product = {
  id: string;
  name: string;
  type: string;
  priceCents: number;
  categoryId: string | null;
  stock: number | null;
  sku: string | null;
  barcode: string | null;
};
type Line = { key: number; product: Product; quantity: number; discountCents: number; note?: string };
type Payment = { method: string; amountCents: number };

export default function Pos(props: {
  shopName: string;
  cashier: string;
  settings: TenantSettings;
  categories: { id: string; name: string; color: string }[];
  products: Product[];
  customers: { id: string; name: string; phone: string | null }[];
  staff: string[];
}) {
  const { settings } = props;
  const [cat, setCat] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [globalDiscount, setGlobalDiscount] = useState(0);
  const [customerId, setCustomerId] = useState("");
  const [extra, setExtra] = useState<Record<string, string>>(
    settings.modules.tables ? { service: "Sur place" } : {},
  );
  const [paying, setPaying] = useState(false);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [entry, setEntry] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ id: string; number: number; change: number } | null>(null);
  const [pending, startTransition] = useTransition();
  const registers = settings.registers?.length ? settings.registers : null;
  const [register, setRegister] = useState("");
  useEffect(() => {
    const saved = window.localStorage.getItem("caisse_poste");
    setRegister(saved && registers?.includes(saved) ? saved : registers?.[0] ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const catColor = (id: string | null) => props.categories.find((c) => c.id === id)?.color ?? "#64748b";

  const visible = props.products.filter((p) => {
    if (search) {
      const q = search.toLowerCase();
      return p.name.toLowerCase().includes(q) || p.sku?.toLowerCase() === q || p.barcode === search;
    }
    return !cat || p.categoryId === cat;
  });

  const lineGross = (l: Line) => Math.round(l.product.priceCents * l.quantity);
  const subtotal = lines.reduce((s, l) => s + lineGross(l) - Math.min(l.discountCents, lineGross(l)), 0);
  const total = Math.max(0, subtotal - globalDiscount);
  const paid = payments.reduce((s, p) => s + p.amountCents, 0);
  const due = Math.max(0, total - paid);
  const change = Math.max(0, paid - total);

  function add(p: Product) {
    if (p.type === "poids") {
      const w = window.prompt(`Poids de « ${p.name} » en kg (ex. 0,350)`, "1");
      const kg = Number(String(w ?? "").replace(",", "."));
      if (!kg || kg <= 0) return;
      setLines((ls) => [...ls, { key: Date.now(), product: p, quantity: kg, discountCents: 0 }]);
      return;
    }
    setLines((ls) => {
      const i = ls.findIndex((l) => l.product.id === p.id && !l.discountCents && !l.note);
      if (i >= 0) return ls.map((l, j) => (j === i ? { ...l, quantity: l.quantity + 1 } : l));
      return [...ls, { key: Date.now(), product: p, quantity: 1, discountCents: 0 }];
    });
  }

  function changeQty(key: number, delta: number) {
    setLines((ls) =>
      ls.flatMap((l) => {
        if (l.key !== key) return [l];
        const q = l.quantity + delta;
        return q <= 0 ? [] : [{ ...l, quantity: q }];
      }),
    );
  }

  function lineDiscount(key: number) {
    const v = window.prompt("Remise sur la ligne (en € ou en %, ex. 2 ou 10%)", "");
    if (v === null) return;
    setLines((ls) =>
      ls.map((l) => {
        if (l.key !== key) return l;
        const gross = lineGross(l);
        const d = v.trim().endsWith("%")
          ? Math.round((gross * Number(v.replace("%", "").replace(",", "."))) / 100)
          : parseEuros(v);
        return { ...l, discountCents: Math.max(0, Math.min(d, gross)) };
      }),
    );
  }

  function lineNote(key: number) {
    const current = lines.find((l) => l.key === key)?.note ?? "";
    const v = window.prompt("Instructions spéciales (ex. sans oignons, bien cuit…)", current);
    if (v === null) return;
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, note: v.trim() || undefined } : l)));
  }

  function askGlobalDiscount() {
    const v = window.prompt("Remise sur le ticket (en € ou en %, ex. 5 ou 10%)", "");
    if (v === null) return;
    const d = v.trim().endsWith("%")
      ? Math.round((subtotal * Number(v.replace("%", "").replace(",", "."))) / 100)
      : parseEuros(v);
    setGlobalDiscount(Math.max(0, Math.min(d, subtotal)));
  }

  function addPayment(method: string) {
    const amount = entry ? parseEuros(entry) : due;
    if (amount <= 0) return;
    setPayments((ps) => [...ps, { method, amountCents: amount }]);
    setEntry("");
  }

  function reset() {
    setLines([]);
    setGlobalDiscount(0);
    setCustomerId("");
    setPayments([]);
    setEntry("");
    setPaying(false);
    setError("");
    setExtra(settings.modules.tables ? { service: "Sur place" } : {});
  }

  function validate() {
    setError("");
    startTransition(async () => {
      const r = await createSale({
        lines: lines.map((l) => ({ productId: l.product.id, quantity: l.quantity, discountCents: l.discountCents, note: l.note })),
        discountCents: globalDiscount,
        payments,
        customerId: customerId || null,
        extra: { ...Object.fromEntries(Object.entries(extra).filter(([, v]) => v)), ...(registers && register ? { caisse: register } : {}) },
      });
      if (!r.ok) {
        setError(r.error);
        return;
      }
      reset();
      setDone({ id: r.id, number: r.number, change: r.change });
    });
  }

  const keypad = useMemo(() => ["7", "8", "9", "4", "5", "6", "1", "2", "3", "0", ",", "⌫"], []);

  return (
    <div className="pos">
      <section className="pos-left">
        <div className="row">
          <Link href="/app" className="btn">← Retour</Link>
          <input
            placeholder="Rechercher ou scanner un code-barres…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && visible.length === 1) {
                add(visible[0]);
                setSearch("");
              }
            }}
            style={{ flex: 1 }}
            autoFocus
          />
        </div>
        <div className="pos-cats">
          <button className={!cat ? "active" : ""} style={!cat ? { background: "#111827" } : {}} onClick={() => setCat(null)}>
            Tout
          </button>
          {props.categories.map((c) => (
            <button
              key={c.id}
              className={cat === c.id ? "active" : ""}
              style={cat === c.id ? { background: c.color } : {}}
              onClick={() => setCat(c.id)}
            >
              {c.name}
            </button>
          ))}
        </div>
        <div className="pos-grid">
          {visible.map((p) => (
            <button key={p.id} className="pos-product" style={{ borderLeftColor: catColor(p.categoryId) }} onClick={() => add(p)}>
              <span>{p.name}</span>
              <span>
                <span className="price">{euros(p.priceCents)}</span>
                {p.type === "poids" && <small> /kg</small>}
                {p.stock !== null && settings.modules.stock && (
                  <small className="muted" style={{ display: "block", color: p.stock <= 0 ? "#dc2626" : undefined }}>
                    Stock : {p.stock}
                  </small>
                )}
              </span>
            </button>
          ))}
          {!visible.length && <p className="muted">Aucun article. Ajoute-en dans « Articles ».</p>}
        </div>
      </section>

      <aside className="pos-right">
        <div className="pos-head">
          <div className="row">
            <b>{props.shopName}</b>
            <span className="spacer" />
            {registers && registers.length > 1 && (
              <select
                value={register}
                onChange={(e) => { setRegister(e.target.value); window.localStorage.setItem("caisse_poste", e.target.value); }}
                style={{ width: "auto", padding: ".2rem .4rem" }}
                title="Poste de caisse"
              >
                {registers.map((r) => <option key={r}>{r}</option>)}
              </select>
            )}
            <small className="muted">Caissier : {props.cashier}</small>
          </div>
          {settings.modules.tables && (
            <div className="row">
              <select value={extra.service ?? ""} onChange={(e) => setExtra({ ...extra, service: e.target.value })} style={{ flex: 1 }}>
                <option>Sur place</option>
                <option>À emporter</option>
                <option>Livraison</option>
              </select>
              <input
                placeholder="N° table"
                value={extra.table ?? ""}
                onChange={(e) => setExtra({ ...extra, table: e.target.value })}
                style={{ width: 100 }}
              />
            </div>
          )}
          {settings.modules.clients && (
            <select value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
              <option value="">— Client de passage —</option>
              {props.customers.map((c) => (
                <option key={c.id} value={c.id}>{c.name}{c.phone ? ` (${c.phone})` : ""}</option>
              ))}
            </select>
          )}
          {settings.modules.prestataire && (
            <select value={extra.prestataire ?? ""} onChange={(e) => setExtra({ ...extra, prestataire: e.target.value })}>
              <option value="">— Prestataire —</option>
              {props.staff.map((n) => <option key={n}>{n}</option>)}
            </select>
          )}
        </div>

        <div className="pos-cart">
          {!lines.length && <p className="muted" style={{ textAlign: "center", marginTop: "2rem" }}>Touchez un article pour l&apos;ajouter</p>}
          {lines.map((l) => {
            const gross = lineGross(l);
            return (
              <div key={l.key} className="cart-line">
                <div>
                  <b>{l.product.name}</b>
                  <div className="muted" style={{ fontSize: ".85rem" }}>
                    {l.product.type === "poids"
                      ? `${l.quantity.toLocaleString("fr-FR")} kg × ${euros(l.product.priceCents)}/kg`
                      : `${euros(l.product.priceCents)} l'unité`}
                    {l.discountCents > 0 && <span style={{ color: "#059669" }}> — remise {euros(l.discountCents)}</span>}
                  </div>
                  {l.note && <div style={{ fontSize: ".85rem", color: "#b45309" }}>📝 {l.note}</div>}
                </div>
                <div style={{ textAlign: "right" }}>
                  <b>{euros(gross - l.discountCents)}</b>
                </div>
                <div className="qty">
                  {l.product.type !== "poids" && (
                    <>
                      <button onClick={() => changeQty(l.key, -1)}>−</button>
                      <span style={{ minWidth: 24, textAlign: "center" }}>{l.quantity}</span>
                      <button onClick={() => changeQty(l.key, 1)}>+</button>
                    </>
                  )}
                  {settings.modules.tables && (
                    <button onClick={() => lineNote(l.key)} title="Instructions spéciales">📝</button>
                  )}
                  <button onClick={() => lineDiscount(l.key)} title="Remise" style={{ width: "auto", padding: "0 .5rem" }}>%</button>
                  <button onClick={() => changeQty(l.key, -l.quantity)} title="Supprimer">🗑</button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="pos-total">
          {globalDiscount > 0 && (
            <div className="row muted">
              Remise ticket <span className="spacer" /> −{euros(globalDiscount)}
            </div>
          )}
          <div className="row">
            <span>Total TTC</span>
            <span className="spacer" />
            <span className="big">{euros(total)}</span>
          </div>
          <div className="row" style={{ marginTop: ".6rem" }}>
            <button className="btn" onClick={askGlobalDiscount} disabled={!lines.length}>Remise</button>
            <button className="btn btn-danger" onClick={reset} disabled={!lines.length}>Annuler</button>
            <button className="btn btn-primary btn-lg" style={{ flex: 1 }} disabled={!lines.length} onClick={() => setPaying(true)}>
              Encaisser
            </button>
          </div>
        </div>
      </aside>

      {paying && (
        <div className="modal-bg">
          <div className="modal">
            <div className="row">
              <h2 style={{ margin: 0 }}>Paiement</h2>
              <span className="spacer" />
              <button className="btn" onClick={() => { setPaying(false); setPayments([]); }}>Fermer</button>
            </div>
            <p style={{ fontSize: "1.1rem" }}>
              Total : <b>{euros(total)}</b> — Reste à payer : <b style={{ color: due ? "#dc2626" : "#059669" }}>{euros(due)}</b>
            </p>
            {payments.map((p, i) => (
              <div key={i} className="row">
                {PAYMENT_LABELS[p.method] ?? p.method} : {euros(p.amountCents)}
                <span className="spacer" />
                <button className="btn" onClick={() => setPayments(payments.filter((_, j) => j !== i))}>×</button>
              </div>
            ))}
            {change > 0 && <p className="ok">Rendu monnaie : <b>{euros(change)}</b></p>}
            {due > 0 && (
              <>
                <input
                  placeholder={`Montant (par défaut ${euros(due)})`}
                  value={entry}
                  onChange={(e) => setEntry(e.target.value)}
                  inputMode="decimal"
                  style={{ fontSize: "1.2rem", marginTop: ".5rem" }}
                />
                <div className="keypad" style={{ marginTop: ".4rem" }}>
                  {keypad.map((k) => (
                    <button key={k} className="btn" onClick={() => setEntry(k === "⌫" ? entry.slice(0, -1) : entry + k)}>{k}</button>
                  ))}
                </div>
                <div className="pay-methods">
                  {settings.paymentMethods.map((m) => (
                    <button key={m} className="btn btn-lg" onClick={() => addPayment(m)}>{PAYMENT_LABELS[m] ?? m}</button>
                  ))}
                </div>
              </>
            )}
            {error && <p className="error">{error}</p>}
            <button className="btn btn-primary btn-lg" style={{ width: "100%" }} disabled={due > 0 || pending} onClick={validate}>
              {pending ? "Enregistrement…" : "Valider la vente"}
            </button>
          </div>
        </div>
      )}

      {done && (
        <div className="modal-bg">
          <div className="modal" style={{ textAlign: "center" }}>
            <div style={{ fontSize: "3rem" }}>✅</div>
            <h2>Vente N° {done.number} enregistrée</h2>
            {done.change > 0 && <p className="ok" style={{ fontSize: "1.3rem" }}>Rendu monnaie : <b>{euros(done.change)}</b></p>}
            <div className="row" style={{ justifyContent: "center", marginTop: "1rem" }}>
              <a className="btn" href={`/app/ticket/${done.id}`} target="_blank" rel="noreferrer">🖨 Imprimer le ticket</a>
              <button className="btn btn-primary" onClick={() => setDone(null)}>Nouvelle vente</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
