import React, { useEffect, useState } from "react";
import { api, records } from "../api.js";
import { ct } from "../commercial-i18n.js";
import { launchCatalogs } from "../launch-messages.js";
import { PageHeader, StateView, useResource } from "../ui.jsx";
import "./commercial.css";
import { DocumentActions } from "./document-tools.jsx";
import { dt } from "../studio-i18n.js";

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
                  {["invoice", "payment_receipt"].includes(doc.shareKind) &&
                    allowed(session, "documents.issue") && (
                      <a
                        className="px-btn px-btn-primary"
                        href={`/documents/issue?kind=${doc.shareKind}&source=${doc.shareResourceId}`}
                      >
                        {dt("officialDocument")}
                      </a>
                    )}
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
              <Settings config={c} onSaved={config.reload} />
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

function InvoiceForm({ session, onIssued }) {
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
                <option key={m}>{m}</option>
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
          {["A4", "A5", "receipt", "thermal"].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>,
      )}
      {error && <p role="alert">{error}</p>}
      <button className="px-btn px-btn-primary">{ct("preview")}</button>
    </form>
  );
}

function Settings({ config, onSaved }) {
  const [body, setBody] = useState({
      industry: "general",
      language: "fr",
      format: "A4",
      ...config.business,
      branding: config.business.branding ?? {},
    }),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <form
      className="px-card cx-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await api("/commercial/configuration", { method: "PUT", body });
          onSaved();
        } catch (e) {
          setError(e.message);
        } finally {
          setBusy(false);
        }
      }}
    >
      {label(
        "industry",
        <select
          value={body.industry}
          onChange={(e) => setBody({ ...body, industry: e.target.value })}
        >
          {Object.keys(config.profiles).map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>,
      )}
      {label(
        "language",
        <select
          value={body.language}
          onChange={(e) => setBody({ ...body, language: e.target.value })}
        >
          <option value="fr">Français</option>
          <option value="en">English</option>
        </select>,
      )}
      {label(
        "format",
        <select
          value={body.format}
          onChange={(e) => setBody({ ...body, format: e.target.value })}
        >
          {["A4", "A5", "receipt", "thermal"].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>,
      )}
      {!config.brandManaged && label(
        "logo",
        <input
          type="file"
          accept="image/png"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            if (file.size > 150000) {
              setError("PNG: 150 KB maximum");
              return;
            }
            const reader = new FileReader();
            reader.onload = () =>
              setBody((b) => ({
                ...b,
                branding: { ...b.branding, logo: String(reader.result) },
              }));
            reader.readAsDataURL(file);
          }}
        />,
      )}
      {[
        "address",
        "phone",
        "email",
        "nif",
        "rccm",
        "color",
        "terms",
        "paymentInstructions",
      ].filter(() => !config.brandManaged).map((k) =>
        label(
          k,
          <input
            maxLength={4000}
            value={body.branding[k] ?? ""}
            onChange={(e) =>
              setBody({
                ...body,
                branding: { ...body.branding, [k]: e.target.value },
              })
            }
          />,
        ),
      )}
      {config.brandManaged && (
        <p>
          {dt("identityManaged")}{" "}
          <a href="/documents/identity">{dt("editIdentity")}</a>
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <button
        className="px-btn px-btn-primary"
        disabled={busy || config.readOnly}
      >
        {ct("save")}
      </button>
    </form>
  );
}

const methodLabels = {
  ORANGE_MONEY: "orangeMoney",
  BANK: "bank",
  CASH: "cash",
};
// Receipts store a method code; older and company receipts may hold free text.
const methodLabel = (method, language) =>
  launchCatalogs[language]?.[methodLabels[method]] ?? method;

export function DocumentPreview({ document: d }) {
  const tr = (k) => ct(k, d.language),
    receipt = d.kind.includes("receipt") || d.kind.startsWith("cash_");
  const rows = d.blank
    ? Array.from({ length: d.format === "thermal" ? 5 : 12 }, () => ({}))
    : (d.items ?? []);
  const money = (value) =>
    value == null
      ? ""
      : `${new Intl.NumberFormat(d.language === "fr" ? "fr-FR" : "en-US", { maximumFractionDigits: d.currency === "GNF" ? 0 : 2 }).format(value)} ${d.currency ?? ""}`;
  return (
    <article
      className={`cx-document cx-${d.format}`}
      style={{ "--document-color": d.brand.color }}
      lang={d.language}
    >
      <header>
        <div>
          {d.brand.logo && (
            <img className="cx-logo" src={d.brand.logo} alt={d.brand.company} />
          )}
          <h1>{d.brand.company}</h1>
          {d.brand.address && <p>{d.brand.address}</p>}
          {(d.brand.phone || d.brand.email) && (
            <p>
              {d.brand.phone} {d.brand.email}
            </p>
          )}
          {(d.brand.nif || d.brand.rccm) && (
            <p>
              {d.brand.nif && `NIF: ${d.brand.nif}`}{" "}
              {d.brand.rccm && `RCCM: ${d.brand.rccm}`}
            </p>
          )}
        </div>
        <div>
          <h2>{d.title}</h2>
          <p>
            {tr("number")}: {d.number ?? "……………………"}
          </p>
          <p>
            {tr("date")}:{" "}
            {d.issuedDate ?? d.issuedAt?.slice(0, 10) ?? "…… / …… / …………"}
          </p>
        </div>
      </header>
      <p className="cx-rule">
        <b>{tr(receipt ? "received" : "customer")}:</b>{" "}
        {d.customer?.name ?? "………………………………………………………………"}
      </p>
      {d.kind === "customer_statement" && !d.blank ? (
        <>
          {d.truncated && <p>{tr("statementTruncated")}</p>}
          <table>
            <thead>
              <tr>
                {["number", "date", "total", "paid", "balance"].map((k) => (
                  <th key={k}>{tr(k)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {d.entries.map((i) => (
                <tr key={i.number}>
                  <td>{i.number}</td>
                  <td>{i.date}</td>
                  <td>{money(i.total)}</td>
                  <td>{money(i.paid)}</td>
                  <td>{money(i.outstanding)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            {tr("collected")}: {money(d.collected)}
          </p>
        </>
      ) : receipt ? (
        <div className="cx-payment-fields">
          <p>
            {tr("amount")}: {money(d.total) || "………………………………………………………………"}
          </p>
          <p>
            {d.blank
              ? `${tr("reason")}: ………………………………………………………………`
              : `${tr("method")}: ${methodLabel(d.method, d.language)}`}
          </p>
          <p>
            {tr("reference")}: {d.reference ?? "………………………………………………………………"}
          </p>
          <p>
            {tr("balance")}:{" "}
            {d.blank ? "………………………………………………………………" : money(d.outstanding)}
          </p>
          {d.blank && (
            <p>☐ Cash / Espèces　 ☐ Orange Money　 ☐ Cheque / Chèque</p>
          )}
        </div>
      ) : (
        <table>
          <thead>
            <tr>
              {["description", "quantity", "discount", "price", "total"].map(
                (k) => (
                  <th key={k}>{tr(k)}</th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((i, n) => (
              <tr key={n}>
                <td>{i.description ?? " "}</td>
                <td>
                  {i.quantity} {i.unit}
                </td>
                <td>{money(i.discount)}</td>
                <td>{money(i.unitPrice)}</td>
                <td>{money(i.lineTotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!receipt && (
        <div className="cx-totals">
          <p>
            {tr("taxAmount")}: {money(d.tax)}
          </p>
          <p>
            <b>
              {tr("total")}: {money(d.total)}
            </b>
          </p>
          <p>
            {tr("paid")}: {money(d.paid)}
          </p>
          <p>
            {tr("balance")}: {money(d.outstanding)}
          </p>
        </div>
      )}
      {d.dueAt && (
        <p>
          {tr("due")}: {d.dueAt}
        </p>
      )}
      <p>{d.brand.paymentInstructions}</p>
      <p>{d.brand.terms}</p>
      <footer>
        <span>{tr("signature")}</span>
        <span>{tr("clientSignature")}</span>
      </footer>
    </article>
  );
}
