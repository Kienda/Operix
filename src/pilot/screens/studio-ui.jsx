import React, { useState } from "react";
import { api } from "../api.js";
import { Dialog, Field, FormError } from "../ui.jsx";
import { getLanguage } from "../i18n.js";
import { dt } from "../studio-i18n.js";
import { put } from "./launch-ui.jsx";
import "./studio.css";

export const ROOT = "/document-studio";
export const KINDS = ["invoice", "proforma", "quotation", "payment_receipt"];
export const LANGUAGES = ["fr", "en", "ar"];
export const INDUSTRIES =
  "general commerce retail wholesale seafood construction real_estate education association logistics printing services technology".split(
    " ",
  );

// Dates and amounts follow the chosen language, not the language of the browser.
const locale = () => (getLanguage() === "fr" ? "fr-FR" : "en-GB");
export const day = (value) => (value ? new Date(value).toLocaleDateString(locale()) : "");
export const moment = (value) =>
  new Date(value).toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" });
export const money = (amount, currency) =>
  `${new Intl.NumberFormat(locale(), { maximumFractionDigits: currency === "GNF" ? 0 : 2 }).format(amount)} ${currency}`;

// ------------------------------------------------------------------ pages
const FACES = {
  sans: "Studio Sans",
  modern: "Studio Modern",
  serif: "Studio Serif",
  arabicSans: "Studio Arabic",
  arabicSerif: "Studio Naskh",
};
/** Draws the instructions computed by the server: the PDF and the screen share one layout. */
function Op({ op, images }) {
  switch (op.k) {
    case "text":
      return (
        <text
          x={op.r ? op.x + op.w : op.x}
          y={op.y}
          fontFamily={FACES[op.f]}
          fontSize={op.s}
          fontWeight={op.b ? 700 : 400}
          fill={op.c}
          direction={op.r ? "rtl" : "ltr"}
          style={{ unicodeBidi: "bidi-override", whiteSpace: "pre" }}
        >
          {op.v}
        </text>
      );
    case "rect":
      return (
        <rect
          x={op.x}
          y={op.y}
          width={op.w}
          height={op.h}
          rx={op.radius}
          fill={op.fill ?? "none"}
          stroke={op.stroke}
          strokeWidth={op.stroke ? (op.lw ?? 1) : undefined}
        />
      );
    case "line":
      return (
        <line
          x1={op.x1}
          y1={op.y1}
          x2={op.x2}
          y2={op.y2}
          stroke={op.c}
          strokeWidth={op.lw}
          strokeDasharray={op.dash ? "1.5 2" : undefined}
        />
      );
    case "image":
      return images[op.src] ? (
        <image
          href={images[op.src]}
          x={op.x}
          y={op.y}
          width={op.w}
          height={op.h}
          preserveAspectRatio="none"
        />
      ) : null;
    case "mark":
      return (
        <g
          transform={`translate(${op.x} ${op.y}) rotate(${op.angle})`}
          opacity={op.opacity}
        >
          {op.ops.map((inner, i) => (
            <Op key={i} op={inner} images={images} />
          ))}
        </g>
      );
    default:
      return null;
  }
}
export function Pages({ document: d, label }) {
  return (
    <div className="ds-pages" data-testid="studio-pages">
      {d.pages.map((page, i) => (
        <svg
          key={i}
          className={`ds-page ${page.w < 300 ? "ds-page-narrow" : ""}`}
          viewBox={`0 0 ${page.w} ${page.h}`}
          role="img"
          aria-label={`${label} ${i + 1}/${d.pages.length}`}
          style={{ "--page-width": `${page.w}pt`, "--page-height": `${page.h}pt` }}
        >
          <rect width={page.w} height={page.h} fill="#ffffff" />
          {page.ops.map((op, n) => (
            <Op key={n} op={op} images={d.images ?? {}} />
          ))}
        </svg>
      ))}
    </div>
  );
}
/** Prints the pages at their real size, without browser margins or the application around. */
export async function printPages({ pages }) {
  await document.fonts.ready;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(
    `@page { size: ${pages[0].w}pt ${pages[0].h}pt; margin: 0 }`,
  );
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  document.documentElement.classList.add("ds-printing");
  try {
    window.print();
  } finally {
    document.documentElement.classList.remove("ds-printing");
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
      (s) => s !== sheet,
    );
  }
}
export async function downloadPdf(path, name, headers) {
  const blob = await api(path, { responseType: "blob", headers });
  const url = URL.createObjectURL(blob),
    link = document.createElement("a");
  link.href = url;
  link.download = `${String(name).replace(/[^\w.-]/g, "_")}.pdf`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ----------------------------------------------------------------- images
const readUrl = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
export const assetUrl = async (id) =>
  readUrl(await api(`${ROOT}/assets/${id}/image`, { responseType: "blob" }));
/**
 * Re-encodes a photo or scan as a small PNG in the browser, so that a picture taken with
 * a phone is accepted and costs little bandwidth. The server validates it again.
 */
export async function preparePng(file, { transparent = false } = {}) {
  const bitmap = await createImageBitmap(file);
  for (let side = 1000; side >= 250; side = Math.floor(side * 0.75)) {
    const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    if (transparent) {
      const data = context.getImageData(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < data.data.length; i += 4) {
        const light = Math.min(data.data[i], data.data[i + 1], data.data[i + 2]);
        // Paper fades out progressively, ink stays.
        const keep = Math.min(1, Math.max(0, (235 - light) / 60));
        data.data[i + 3] = Math.round(data.data[i + 3] * keep);
      }
      context.putImageData(data, 0, 0);
    }
    const blob = await new Promise((done) => canvas.toBlob(done, "image/png"));
    if (blob && blob.size <= 480_000) return blob;
  }
  throw new Error(dt("imageHint"));
}
export const uploadImage = (id, blob) =>
  api(`${ROOT}/assets/${id}/image`, {
    method: "POST",
    rawBody: blob,
    contentType: blob.type,
  });

// ------------------------------------------------------------------ forms
export const Pick = ({ label, value, onChange, options, disabled, hint }) => (
  <Field label={label} hint={hint}>
    {(p) => (
      <select
        {...p}
        disabled={disabled}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
    )}
  </Field>
);
export const Entry = ({ label, value, onChange, hint, multiline, required, ...props }) => (
  <Field label={label} hint={hint} required={required}>
    {(p) =>
      multiline ? (
        <textarea
          {...p}
          {...props}
          rows={3}
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          {...p}
          {...props}
          required={required}
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value)}
        />
      )
    }
  </Field>
);
export const Toggle = ({ label, checked, onChange, disabled }) => (
  <label className="lx-check">
    <input
      type="checkbox"
      checked={!!checked}
      disabled={disabled}
      onChange={(e) => onChange(e.target.checked)}
    />
    <span>{label}</span>
  </label>
);
export const Choices = ({ legend, values, onChange, options }) => (
  <fieldset className="ds-choices">
    <legend>{legend}</legend>
    {options.map((o) => (
      <Toggle
        key={o.value}
        label={o.label}
        checked={values.includes(o.value)}
        onChange={(on) =>
          onChange(
            on
              ? [...values, o.value]
              : values.filter((v) => v !== o.value),
          )
        }
      />
    ))}
  </fieldset>
);

/** Asks for a name, then runs the creation; errors stay visible in the dialog. */
export function NameDialog({ title, description, initial, confirm, onConfirm, onClose, children }) {
  const [name, setName] = useState(initial),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <Dialog title={title} description={description} onClose={onClose}>
      <form
        className="px-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            await onConfirm(name.trim());
          } catch (err) {
            setError(err.message);
            setBusy(false);
          }
        }}
      >
        <Entry
          label={dt("templateName")}
          value={name}
          onChange={setName}
          maxLength={120}
          required
          data-autofocus
        />
        {children}
        {error && <FormError>{error}</FormError>}
        <button className="px-btn px-btn-primary" disabled={busy || !name.trim()}>
          {confirm}
        </button>
      </form>
    </Dialog>
  );
}
export const setDefault = (kind, templateKey) =>
  put(`${ROOT}/templates/defaults`, { kind, templateKey });
