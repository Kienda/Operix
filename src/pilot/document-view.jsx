import React from "react";
import { Mail, MapPin, Phone } from "lucide-react";
import { amountInWords } from "./amount-words.js";
import { ct } from "./commercial-i18n.js";
import { launchCatalogs } from "./launch-messages.js";
import "./document.css";

const methodLabels = {
  ORANGE_MONEY: "orangeMoney",
  BANK: "bank",
  CASH: "cash",
};
const enteredMethods = {
  Cash: "methodCash",
  "Bank transfer": "methodTransfer",
  Cheque: "methodCheque",
  Card: "methodCard",
  Other: "methodOther",
};
// Receipts store a method code; older and company receipts may hold free text.
export const methodLabel = (method, language) =>
  enteredMethods[method]
    ? ct(enteredMethods[method], language)
    : (launchCatalogs[language]?.[methodLabels[method]] ?? method);

const channel = (hex, at) => {
  const v = parseInt(hex.slice(at, at + 2), 16) / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex) =>
  0.2126 * channel(hex, 1) +
  0.7152 * channel(hex, 3) +
  0.0722 * channel(hex, 5);
/** Keeps text readable whatever colour the company picks. */
function palette(color, accent) {
  const light = luminance(color);
  return {
    "--doc": color,
    "--doc-on": light > 0.36 ? "#14252f" : "#ffffff",
    "--doc-ink": light > 0.3 ? "#14252f" : color,
    "--doc-accent": accent || color,
  };
}

const UNPRICED = ["delivery_note"];
const UNPAID = ["proforma", "quotation", "purchase_order", "credit_note"];
/** Table rows that fill one page, as on a pad, once the other lines are counted. */
const ROWS = { A4: 14, A5: 7, receipt: 6, thermal: 0 };
// French puts a space before the colon.
const colon = (language) => (language === "fr" ? "\u00a0:" : ":");

const Line = ({ label, value, language, className = "" }) => (
  <p className={`dx-line ${className}`}>
    <span>
      {label}
      {colon(language)}
    </span>{" "}
    <b>{value || "\u00a0"}</b>
  </p>
);
function DateBox({ date, language }) {
  const [year, month, day] = date ? date.split("-") : [];
  return (
    <div className="dx-date">
      {[
        ["day", day],
        ["month", month],
        ["year", year],
      ].map(([key, value]) => (
        <div key={key}>
          <span>{ct(key, language)}</span> <b>{value ?? "\u00a0"}</b>
        </div>
      ))}
    </div>
  );
}

export function DocumentPreview({ document: d }) {
  const tr = (k) => ct(k, d.language),
    brand = d.brand,
    design = brand.design ?? {},
    receipt = d.kind.includes("receipt") || d.kind.startsWith("cash_"),
    statement = d.kind === "customer_statement" && !d.blank,
    priced = !UNPRICED.includes(d.kind),
    style = design.style ?? "carnet",
    date = d.issuedDate ?? d.issuedAt?.slice(0, 10);
  const number = new Intl.NumberFormat(
    d.language === "fr" ? "fr-FR" : "en-US",
    {
      maximumFractionDigits: d.currency === "GNF" ? 0 : 2,
    },
  );
  // The narrow space French uses for thousands all but vanishes in some fonts.
  const figure = (value) =>
    value == null ? "" : number.format(value).replaceAll("\u202f", "\u00a0");
  // The total carries the currency, so table cells stay as short as on a pad.
  const money = (value) =>
    value == null ? "" : `${figure(value)} ${d.currency ?? ""}`;
  const words =
    design.amountInWords === false || d.blank
      ? ""
      : amountInWords(d.total, d.currency, d.language);
  const showWords = design.amountInWords !== false && (d.blank || words);
  const items = d.items ?? [],
    discounted = items.some((i) => Number(i.discount) > 0);
  // Columns are dropped rather than left empty, as on a printed pad.
  const columns = [
    ["rank", (i, n) => n + 1],
    ["description", (i) => i.description],
    ["quantity", (i) => `${i.quantity} ${i.unit ?? ""}`],
    ...(priced ? [["price", (i) => figure(i.unitPrice)]] : []),
    ...(discounted ? [["discount", (i) => figure(i.discount)]] : []),
    ...(priced ? [["lineAmount", (i) => figure(i.lineTotal)]] : []),
  ];
  const fields =
    d.fields ??
    (d.blank
      ? (design.fields ?? []).map((label) => ({ label, value: "" }))
      : []);
  const taxed = Number(d.tax) > 0,
    reason =
      d.reason ||
      d.invoiceBalances?.map((i) => i.number).join(", ") ||
      d.invoiceNumber;
  const photos = design.photos ?? [];
  const otherLines =
    Math.ceil(fields.length / 2) +
    // These two put the company above the title instead of beside it.
    (["cadre", "sobre"].includes(style) ? 3 : 0) +
    (photos.length ? 1 : 0) +
    (taxed ? 2 : 0) +
    [d.dueAt, brand.paymentInstructions, brand.terms].filter(Boolean).length;
  const filler =
    d.blank && d.format === "thermal"
      ? 5
      : Math.max(0, (ROWS[d.format] ?? 0) - otherLines - items.length);
  const rows = [...items, ...Array.from({ length: filler }, () => null)];
  return (
    <article
      className={`cx-document cx-${d.format} dx-${style}${receipt ? " dx-is-receipt" : ""}${statement ? " dx-is-statement" : ""}`}
      style={
        // Till rolls print in black only.
        d.format === "thermal"
          ? palette("#000000")
          : palette(brand.color, design.accent)
      }
      lang={d.language}
    >
      <header className={brand.logo ? "dx-head" : "dx-head dx-no-logo"}>
        {brand.logo && (
          <img className="cx-logo" src={brand.logo} alt={brand.company} />
        )}
        <div className="dx-name">
          <h1>{brand.company}</h1>
          {design.secondName && (
            <p className="dx-second" dir="auto">
              {design.secondName}
            </p>
          )}
          {design.tagline && <p className="dx-tagline">{design.tagline}</p>}
        </div>
        <div className="dx-contact">
          {brand.phone && (
            <p>
              <Phone aria-hidden="true" /> {brand.phone}
            </p>
          )}
          {brand.email && (
            <p>
              <Mail aria-hidden="true" /> {brand.email}
            </p>
          )}
          {brand.address && (
            <p>
              <MapPin aria-hidden="true" /> {brand.address}
            </p>
          )}
          {brand.rccm && (
            <p>
              RCCM{colon(d.language)} {brand.rccm}
            </p>
          )}
          {brand.nif && (
            <p>
              NIF{colon(d.language)} {brand.nif}
            </p>
          )}
        </div>
      </header>
      <div className="dx-top">
        <div className="dx-title">
          <h2>{d.title}</h2>
          <p className="dx-number">
            N° <b>{d.number ?? "……………………"}</b>
          </p>
        </div>
        {photos.length > 0 && (
          <div className="dx-photos">
            {photos.map((src) => (
              <img key={src.slice(-40)} src={src} alt="" />
            ))}
          </div>
        )}
        {receipt && (
          <div className="dx-amount">
            <span>{tr("amount")}</span> <b>{money(d.total) || "\u00a0"}</b>
          </div>
        )}
        <DateBox date={date} language={d.language} />
      </div>

      <section className="dx-party">
        <Line
          language={d.language}
          label={tr(
            d.kind === "cash_disbursement"
              ? "paidTo"
              : receipt
                ? "received"
                : "customer",
          )}
          value={d.customer?.name}
        />
        {(d.blank || d.customer?.address) && (
          <Line
            language={d.language}
            label={tr("address")}
            value={d.customer?.address}
          />
        )}
        {(d.blank || d.customer?.phone) && (
          <Line
            language={d.language}
            label={tr("phone")}
            value={d.customer?.phone}
          />
        )}
        {fields.map((f) => (
          <Line
            language={d.language}
            key={f.label}
            label={f.label}
            value={f.value}
          />
        ))}
      </section>

      {statement ? (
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
            {tr("collected")}
            {colon(d.language)} {money(d.collected)}
          </p>
        </>
      ) : receipt ? (
        <section className="dx-party">
          {showWords && (
            <Line
              language={d.language}
              className="dx-words"
              label={tr("sumOf")}
              value={words}
            />
          )}
          {(d.blank || reason) && (
            <Line language={d.language} label={tr("reason")} value={reason} />
          )}
          {d.blank ? (
            <p className="dx-methods">
              {["methodCash", null, "methodCheque", "methodTransfer"].map(
                (k) => (
                  <span key={k ?? "om"}>
                    <i /> {k ? tr(k) : "Orange Money"}
                  </span>
                ),
              )}
            </p>
          ) : (
            d.method && (
              <Line
                language={d.language}
                label={tr("method")}
                value={methodLabel(d.method, d.language)}
              />
            )
          )}
          {d.reference && (
            <Line
              language={d.language}
              label={tr("reference")}
              value={d.reference}
            />
          )}
          {(d.blank || d.outstanding != null) && (
            <Line
              language={d.language}
              label={tr("balance")}
              value={money(d.outstanding)}
            />
          )}
        </section>
      ) : (
        <table>
          <thead>
            <tr>
              {columns.map(([k]) => (
                <th key={k} className={`dx-col-${k}`}>
                  {k === "quantity"
                    ? design.quantityLabel || tr("quantityShort")
                    : tr(k)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((item, n) => (
              <tr key={n} className={item ? undefined : "dx-filler"}>
                {columns.map(([k, render]) => (
                  <td key={k} className={`dx-col-${k}`}>
                    {item ? render(item, n) : "\u00a0"}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {!receipt && priced && (
        <div className="dx-sums">
          {taxed && (
            <>
              <p>
                <span>{tr("subtotal")}</span> <b>{money(d.subtotal)}</b>
              </p>
              <p>
                <span>
                  {tr("taxAmount")}
                  {d.taxRate ? ` ${d.taxRate} %` : ""}
                </span>{" "}
                <b>{money(d.tax)}</b>
              </p>
            </>
          )}
          <p className="dx-total">
            <span>{tr(taxed || d.blank ? "totalTaxed" : "total")}</span>{" "}
            <b>{money(d.total) || "\u00a0"}</b>
          </p>
        </div>
      )}
      {!receipt && !statement && priced && showWords && (
        <p className="dx-line dx-words">
          <span>
            {tr(
              ["invoice", "shipping_invoice", "proforma"].includes(d.kind)
                ? "closedInvoice"
                : "closedDocument",
            )}
            {colon(d.language)}
          </span>{" "}
          <b>{words || "\u00a0"}</b>
        </p>
      )}
      {!receipt && priced && !UNPAID.includes(d.kind) && (
        <div className="dx-paid">
          <Line
            language={d.language}
            label={tr("paid")}
            value={money(d.paid)}
          />
          <Line
            language={d.language}
            label={tr("balance")}
            value={money(d.outstanding)}
          />
        </div>
      )}
      {d.dueAt && (
        <p className="dx-note">
          {tr("due")}
          {colon(d.language)}{" "}
          <b>{d.dueAt.slice(0, 10).split("-").reverse().join("/")}</b>
        </p>
      )}
      {brand.paymentInstructions && (
        <p className="dx-note">{brand.paymentInstructions}</p>
      )}
      {brand.terms && <p className="dx-note">{brand.terms}</p>}
      <footer>
        <span>
          <u>{design.signatureLeft || tr("signature")}</u>
          {design.signer && <b>{design.signer}</b>}
        </span>
        {design.message && <em>{design.message}</em>}
        <span>
          <u>{design.signatureRight || tr("clientSignature")}</u>
        </span>
      </footer>
    </article>
  );
}
