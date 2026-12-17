import React, { useEffect, useState } from "react";
import { api, records } from "../api.js";
import { ct } from "../commercial-i18n.js";
import { getLanguage } from "../i18n.js";
import { DocumentPreview, methodLabel } from "../document-view.jsx";
import { PageHeader, StateView, useResource } from "../ui.jsx";
import "./commercial.css";
import { DocumentSettings, FormatOptions } from "./document-design.jsx";
import { DocumentActions } from "./document-tools.jsx";

const allowed = (s, p) => s.permissions.includes(p);
const line = () => ({
  description: "",
  quantity: "1",
  unit: "piece",
  unitPrice: "",
  discount: "0",
});
const label = (key, input) => (
  <label className="cx-field">
    <span>{ct(key)}</span>
    {input}
  </label>
);
const Button = ({ children, ...props }) => (
  <button type="button" className="px-btn px-btn-secondary" {...props}>
    {children}
  </button>
);
/** Short enough to read out and search for; it is also printed on the receipt. */
const paymentNumber = () => {
  const letters = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
  const random = [...crypto.getRandomValues(new Uint32Array(6))]
    .map((n) => letters[n % letters.length])
    .join("");
  return `PAY-${new Date().toISOString().slice(2, 10).replaceAll("-", "")}-${random}`;
};
const post = (path, body) => api(path, { method: "POST", body });

export default function Commercial({ session }) {
  const config = useResource(() => api("/commercial/configuration"), []);
  const [tab, setTab] = useState(
    allowed(session, "invoices.view") ? "invoices" : "stationery",
  );
  const [doc, setDoc] = useState(null);
  // Kept here: the form is rebuilt when the saved settings are read again.
  const [saved, setSaved] = useState(false);
  return (
    <>
      <PageHeader title={ct("title")} />
      <div className="cx-tabs">
        {["invoices", "statement", "stationery", "settings"]
          .filter((k) =>
            k === "invoices"
              ? allowed(session, "invoices.view")
              : k === "statement"
                ? [
                    "customers.view_financials",
                    "invoices.view",
                    "payments.view",
                    "balances.view",
                  ].every((p) => allowed(session, p))
                : k === "stationery"
                  ? allowed(session, "documents.view")
                  : allowed(session, "settings.manage"),
          )
          .map((k) => (
            <Button
              key={k}
              aria-pressed={tab === k}
              onClick={() => {
                setTab(k);
                setSaved(false);
                setDoc(null);
              }}
            >
              {ct(k)}
            </Button>
          ))}
      </div>
      <StateView resource={config}>
        {(c) => (
          <>
            {c.readOnly && <p role="status">{ct("readonly")}</p>}
            {doc ? (
              <>
                <div className="cx-tabs">
                  <Button onClick={() => setDoc(null)}>{ct("close")}</Button>
                  <Button onClick={() => window.print()}>{ct("print")}</Button>
                </div>
                <DocumentPreview document={doc} />
                <DocumentActions document={doc} session={session} />
              </>
            ) : tab === "invoices" ? (
              <Invoices session={session} config={c} onDocument={setDoc} />
            ) : tab === "statement" ? (
              <CustomerStatement onDocument={setDoc} />
            ) : tab === "stationery" ? (
              <Stationery config={c} onDocument={setDoc} />
            ) : (
              <DocumentSettings
                config={c}
                company={session.organization.name}
                saved={saved}
                onEdit={() => setSaved(false)}
                onSaved={() => {
                  setSaved(true);
                  config.reload();
                }}
              />
            )}
          </>
        )}
      </StateView>
    </>
  );
}

function CustomerStatement({ onDocument }) {
  const customers = useResource(
    () => records.list("customers", { limit: 100 }),
    [],
  );
  const [customer, setCustomer] = useState(""),
    [currency, setCurrency] = useState("GNF"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(null);
  return (
    <StateView resource={customers}>
      {(rows) => (
        <form
          className="px-card"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            try {
              onDocument(
                await api(
                  `/commercial/customers/${customer}/statement?currency=${currency}`,
                ),
              );
            } catch (err) {
              setError(err.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {label(
            "customer",
            <select
              required
              value={customer}
              onChange={(e) => setCustomer(e.target.value)}
            >
              <option value="" />
              {rows.data.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>,
          )}
          {label(
            "currency",
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
            >
              {["GNF", "USD", "EUR"].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>,
          )}
          {error && <p role="alert">{error}</p>}
          <button className="px-btn px-btn-primary" disabled={busy}>
            {ct("statement")}
          </button>
        </form>
      )}
    </StateView>
  );
}

function Invoices({ session, config, onDocument }) {
  const invoices = useResource(() => api("/finance/invoices"), []);
  const [creating, setCreating] = useState(false),
    [selected, setSelected] = useState(null),
    [error, setError] = useState("");
  async function open(id) {
    try {
      setError("");
      onDocument({
        ...(await api(`/commercial/invoices/${id}/document`)),
        shareKind: "invoice",
        shareResourceId: id,
      });
    } catch (e) {
      setError(e.message);
    }
  }
  return (
    <>
      <div className="cx-tabs">
        {allowed(session, "invoices.create") &&
          allowed(session, "invoices.issue") &&
          !config.readOnly && (
            <Button onClick={() => setCreating((v) => !v)}>
              {ct("create")}
            </Button>
          )}
        <Button onClick={invoices.reload}>{ct("refresh")}</Button>
      </div>
      {error && <p role="alert">{error}</p>}
      {creating && (
        <InvoiceForm
          session={session}
          fieldLabels={config.brand.design?.fields ?? []}
          onIssued={async (id) => {
            setCreating(false);
            invoices.reload();
            await open(id);
          }}
        />
      )}
      <StateView
        resource={invoices}
        isEmpty={(rows) => !rows.length}
        empty={ct("empty")}
      >
        {(rows) => (
          <div className="cx-table">
            <table>
              <thead>
                <tr>
                  {["number", "total", "paid", "balance"].map((k) => (
                    <th key={k}>{ct(k)}</th>
                  ))}
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      {row.number}
                      <small>{row.status}</small>
                    </td>
                    <td>
                      {row.total} {row.currency}
                    </td>
                    <td>{row.paid}</td>
                    <td>
                      {row.outstanding} {row.currency}
                    </td>
                    <td>
                      <Button onClick={() => open(row.id)}>
                        {ct("preview")}
                      </Button>
                      {allowed(session, "payments.record") &&
                        !config.readOnly && (
                          <Button onClick={() => setSelected(row)}>
                            {ct("payment")}
                          </Button>
                        )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </StateView>
      {selected && (
        <PaymentForm
          invoice={selected}
          session={session}
          onClose={() => setSelected(null)}
          onDocument={onDocument}
          onUpdated={invoices.reload}
        />
      )}
    </>
  );
}

function InvoiceForm({ session, fieldLabels, onIssued }) {
  const key = `operix.invoice.draft:${session.organization.id}:${session.user.id}`;
  const [body, setBody] = useState(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(key));
      if (raw?.requestId && Array.isArray(raw.items)) return raw;
    } catch {
      /* unavailable */
    }
    return {
      requestId: crypto.randomUUID(),
      customerId: "",
      currency: "GNF",
      taxRate: "0",
      kind: "invoice",
      items: [line()],
    };
  });
  const customers = useResource(
    () => records.list("customers", { limit: 100 }),
    [],
  );
  const inventory = useResource(
    () =>
      session.permissions.includes("inventory.view") &&
      session.permissions.includes("inventory.issue")
        ? api("/inventory/items")
        : Promise.resolve([]),
    [session.permissions],
  );
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(body));
    } catch {
      /* storage unavailable */
    }
  }, [key, body]);
  const change = (key, value) => setBody((b) => ({ ...b, [key]: value }));
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const customer = customers.data.data.find(
        (c) => c.id === body.customerId,
      );
      const result = await post("/commercial/invoices", {
        ...body,
        fields: fieldLabels
          .map((label) => ({ label, value: body.fields?.[label]?.trim() }))
          .filter((f) => f.value),
        branchId: customer?.branchId ?? undefined,
      });
      try {
        localStorage.removeItem(key);
      } catch {
        /* unavailable */
      }
      await onIssued(result.id);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="px-card cx-form" onSubmit={submit}>
      <p>{ct("draft")}</p>
      <StateView resource={customers}>
        {(rows) =>
          label(
            "customer",
            <select
              required
              value={body.customerId}
              onChange={(e) => change("customerId", e.target.value)}
            >
              <option value="">—</option>
              {rows.data.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>,
          )
        }
      </StateView>
      <div className="cx-grid">
        {label(
          "currency",
          <select
            value={body.currency}
            onChange={(e) => change("currency", e.target.value)}
          >
            {["GNF", "USD", "EUR"].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>,
        )}
        {label(
          "kind",
          <select
            value={body.kind}
            onChange={(e) => change("kind", e.target.value)}
          >
            <option value="invoice">{ct("invoices")}</option>
            <option value="shipping_invoice">{ct("shipping")}</option>
          </select>,
        )}
        {label(
          "due",
          <input
            type="date"
            value={body.dueAt ?? ""}
            onChange={(e) => change("dueAt", e.target.value || undefined)}
          />,
        )}
        {label(
          "tax",
          <input
            required
            inputMode="decimal"
            value={body.taxRate}
            onChange={(e) => change("taxRate", e.target.value)}
          />,
        )}
      </div>
      {fieldLabels.length > 0 && (
        <div className="cx-grid">
          {fieldLabels.map((name) => (
            <label className="cx-field" key={name}>
              <span>{name}</span>
              <input
                maxLength={200}
                value={body.fields?.[name] ?? ""}
                onChange={(e) =>
                  change("fields", { ...body.fields, [name]: e.target.value })
                }
              />
            </label>
          ))}
        </div>
      )}
      {body.items.map((item, i) => (
        <fieldset key={i} className="cx-grid">
          <legend>{i + 1}</legend>
          {session.permissions.includes("inventory.view") &&
            session.permissions.includes("inventory.issue") && (
              <StateView resource={inventory}>
                {(products) =>
                  label(
                    "stockProduct",
                    <select
                      value={item.inventoryItemId ?? ""}
                      onChange={(e) => {
                        const product = products.find(
                          (p) => p.id === e.target.value,
                        );
                        change(
                          "items",
                          body.items.map((v, n) =>
                            n === i
                              ? {
                                  ...v,
                                  inventoryItemId: product?.id,
                                  ...(product
                                    ? {
                                        description: product.name,
                                        unit: product.unit,
                                        unitPrice: "",
                                      }
                                    : {}),
                                }
                              : v,
                          ),
                        );
                      }}
                    >
                      <option value="">{ct("noStock")}</option>
                      {products
                        .filter((p) => p.currency === body.currency)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.code} — {p.name} ({p.quantity} {p.unit})
                          </option>
                        ))}
                    </select>,
                  )
                }
              </StateView>
            )}
          {["description", "quantity", "unit", "unitPrice", "discount"].map(
            (k) =>
              label(
                k === "unitPrice" ? "price" : k,
                <input
                  required
                  maxLength={k === "description" ? 300 : 30}
                  value={item[k]}
                  inputMode={
                    ["quantity", "unitPrice", "discount"].includes(k)
                      ? "decimal"
                      : "text"
                  }
                  onChange={(e) =>
                    change(
                      "items",
                      body.items.map((v, n) =>
                        n === i ? { ...v, [k]: e.target.value } : v,
                      ),
                    )
                  }
                />,
              ),
          )}
          <Button
            disabled={body.items.length === 1}
            onClick={() =>
              change(
                "items",
                body.items.filter((_, n) => n !== i),
              )
            }
          >
            {ct("remove")}
          </Button>
        </fieldset>
      ))}
      <Button
        disabled={body.items.length >= 100}
        onClick={() => change("items", [...body.items, line()])}
      >
        {ct("add")}
      </Button>
      <Button
        disabled={body.items.length >= 100}
        onClick={() =>
          change("items", [
            ...body.items,
            { ...line(), description: ct("labour"), unit: ct("flatRate") },
          ])
        }
      >
        {ct("addLabour")}
      </Button>
      {error && <p role="alert">{error}</p>}
      <button
        className="px-btn px-btn-primary"
        disabled={busy || customers.loading || !!customers.error}
      >
        {busy ? ct("loading") : ct("create")}
      </button>
    </form>
  );
}

function PaymentForm({ invoice, session, onClose, onDocument, onUpdated }) {
  const [body, setBody] = useState({
    amount: "",
    method: "Cash",
    reference: "",
    number: paymentNumber(),
    receivedAt: new Date().toISOString(),
  });
  const [payment, setPayment] = useState(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function action(task) {
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="px-card cx-form"
      onSubmit={(e) => {
        e.preventDefault();
        action(async () =>
          setPayment(
            await post("/finance/payments", {
              ...body,
              currency: invoice.currency,
              customerId: invoice.customerId,
              branchId: invoice.branchId ?? undefined,
              allocations: [{ invoiceId: invoice.id, amount: body.amount }],
            }),
          ),
        );
      }}
    >
      <h2>
        {invoice.number} · {ct("payment")}
      </h2>
      <p>{ct("manual")}</p>
      {!payment ? (
        <>
          {label(
            "amount",
            <input
              required
              inputMode="decimal"
              value={body.amount}
              onChange={(e) => setBody({ ...body, amount: e.target.value })}
            />,
          )}
          {label(
            "method",
            <select
              value={body.method}
              onChange={(e) => setBody({ ...body, method: e.target.value })}
            >
              {[
                "Cash",
                "Orange Money",
                "MTN Mobile Money",
                "Bank transfer",
                "Cheque",
                "Card",
                "Other",
              ].map((m) => (
                <option key={m} value={m}>
                  {methodLabel(m, getLanguage())}
                </option>
              ))}
            </select>,
          )}
          {label(
            "reference",
            <input
              maxLength={200}
              value={body.reference}
              onChange={(e) => setBody({ ...body, reference: e.target.value })}
            />,
          )}
          <button className="px-btn px-btn-primary" disabled={busy}>
            {ct("payment")}
          </button>
        </>
      ) : (
        <>
          <p>{payment.status === "VERIFIED" ? ct("saved") : ct("pending")}</p>
          {payment.status !== "VERIFIED" &&
            allowed(session, "payments.verify") && (
              <Button
                disabled={busy}
                onClick={() =>
                  action(async () => {
                    setPayment(
                      await post(`/finance/payments/${payment.id}/verify`),
                    );
                    onUpdated();
                  })
                }
              >
                {ct("verify")}
              </Button>
            )}
          {payment.status === "VERIFIED" &&
            allowed(session, "receipts.view") && (
              <Button
                disabled={busy}
                onClick={() =>
                  action(async () => {
                    const receipt = await api(
                      `/finance/payments/${payment.id}/receipt`,
                    );
                    if (receipt.document)
                      onDocument({
                        ...receipt.document,
                        shareKind: "payment_receipt",
                        shareResourceId: payment.id,
                      });
                  })
                }
              >
                {ct("receipt")}
              </Button>
            )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <Button disabled={busy} onClick={onClose}>
        {ct("close")}
      </Button>
    </form>
  );
}

function Stationery({ config, onDocument }) {
  const [kind, setKind] = useState("invoice"),
    [language, setLanguage] = useState("fr"),
    [format, setFormat] = useState("A4"),
    [error, setError] = useState("");
  return (
    <form
      className="px-card cx-form"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          setError("");
          onDocument(
            await api(
              `/commercial/stationery?${new URLSearchParams({ kind, language, format })}`,
            ),
          );
        } catch (e) {
          setError(e.message);
        }
      }}
    >
      <p>{ct("blank")}</p>
      {label(
        "kind",
        <select value={kind} onChange={(e) => setKind(e.target.value)}>
          {Object.entries(config.templates).map(([k, n]) => (
            <option key={k} value={k}>
              {n[language === "fr" ? 1 : 0]}
            </option>
          ))}
        </select>,
      )}
      {label(
        "language",
        <select value={language} onChange={(e) => setLanguage(e.target.value)}>
          <option value="fr">Français</option>
          <option value="en">English</option>
        </select>,
      )}
      {label(
        "format",
        <select value={format} onChange={(e) => setFormat(e.target.value)}>
          <FormatOptions />
        </select>,
      )}
      {error && <p role="alert">{error}</p>}
      <button className="px-btn px-btn-primary">{ct("preview")}</button>
    </form>
  );
}
