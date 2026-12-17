import React, { useState } from "react";
import { api } from "../api.js";
import { ct } from "../commercial-i18n.js";
import { DocumentPreview } from "../document-view.jsx";
import { fitLogo, fitPhoto, shrinkLogo } from "../fit-image.js";

const FORMATS = ["A4", "A5", "receipt", "thermal"];
export const FormatOptions = () =>
  FORMATS.map((f) => (
    <option key={f} value={f}>
      {["A4", "A5"].includes(f) ? f : ct(`format_${f}`)}
    </option>
  ));
const COLORS = [
  "#0b4ea2",
  "#07354a",
  "#0f6b3a",
  "#8c1d2c",
  "#c2410c",
  "#171717",
];
const DEFAULT_COLOR = "#07354a";

const Field = ({ name, hint, children }) => (
  <label className="cx-field">
    <span>{ct(name)}</span>
    {children}
    {hint && <small>{ct(hint)}</small>}
  </label>
);

/** Invented figures: the preview never shows a real customer. */
function sample(kind, config, body, company) {
  const { language, branding } = body,
    receipt = kind === "payment_receipt",
    fr = language === "fr",
    design = branding.design;
  return {
    kind,
    language,
    format: receipt ? design.receiptFormat || body.format : body.format,
    title: config.templates[kind][fr ? 1 : 0],
    number: receipt ? "RCT-PAY-261216-K7Q2MX" : "INV-000124",
    issuedDate: "2026-12-16",
    brand: {
      ...branding,
      company,
      color: branding.color || DEFAULT_COLOR,
      design: { ...design, fields: design.fields.filter((f) => f.trim()) },
    },
    customer: {
      name: "Mariama Camara",
      address: "Kipé, Conakry",
      phone: "+224 600 00 00 00",
    },
    fields: receipt
      ? []
      : design.fields
          .filter((f) => f.trim())
          .map((label) => ({ label, value: "…" })),
    currency: "GNF",
    method: "Orange Money",
    reference: "OM-458120",
    reason: "INV-000124",
    items: [
      ["sampleItem1", "3", "850000", "2550000"],
      ["sampleItem2", "2", "620000", "1240000"],
      ["labour", "1", "450000", "450000"],
    ].map(([key, quantity, unitPrice, lineTotal]) => ({
      description: ct(key, language),
      quantity,
      unitPrice,
      lineTotal,
      discount: "0",
    })),
    subtotal: "4240000",
    tax: "0",
    total: receipt ? "2000000" : "4240000",
    paid: "2000000",
    outstanding: "2240000",
  };
}

export function DocumentSettings({ config, company, saved, onEdit, onSaved }) {
  const [body, setBody] = useState(() => {
    const branding = config.business.branding ?? {};
    return {
      industry: "general",
      language: "fr",
      format: "A4",
      ...config.business,
      branding: {
        ...branding,
        design: {
          style: "carnet",
          amountInWords: true,
          message:
            (config.business.language ?? "fr") === "fr"
              ? "Merci pour votre confiance !"
              : "Thank you for your business!",
          ...branding.design,
          fields: branding.design?.fields ?? [],
          photos: branding.design?.photos ?? [],
        },
      },
    };
  });
  const [kind, setKind] = useState("invoice"),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const { branding } = body,
    { design } = branding;
  const update = (change) => {
    onEdit();
    setBody(change);
  };
  const set = (key, value) => update((b) => ({ ...b, [key]: value }));
  const brand = (key, value) =>
    update((b) => ({ ...b, branding: { ...b.branding, [key]: value } }));
  const look = (key, value) =>
    update((b) => ({
      ...b,
      branding: {
        ...b.branding,
        design: { ...b.branding.design, [key]: value },
      },
    }));
  async function pick(event, task) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    try {
      await task(file);
    } catch {
      setError(ct("badImage"));
    }
  }
  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const fields = [
        ...new Set(design.fields.map((f) => f.trim()).filter(Boolean)),
      ];
      const next = { ...design, fields };
      for (const key of ["accent", "receiptFormat"])
        if (!next[key]) delete next[key];
      await api("/commercial/configuration", {
        method: "PUT",
        body: {
          industry: body.industry,
          language: body.language,
          format: body.format,
          branding: {
            ...branding,
            logo: (await shrinkLogo(branding.logo)) ?? "",
            design: next,
          },
        },
      });
      onSaved();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const text = (name, value, change, maxLength, hint) => (
    <Field key={name} name={name} hint={hint}>
      <input
        maxLength={maxLength}
        value={value ?? ""}
        dir={name === "secondName" ? "auto" : undefined}
        onChange={(e) => change(e.target.value)}
      />
    </Field>
  );
  return (
    <div className="dd-layout">
      <form className="px-card cx-form" onSubmit={save}>
        <fieldset className="dd-group">
          <legend>{ct("look")}</legend>
          <div className="dd-styles">
            {config.styles.map((s) => (
              <label key={s} className="dd-style">
                <input
                  type="radio"
                  name="style"
                  value={s}
                  checked={design.style === s}
                  onChange={() => look("style", s)}
                />
                <span>
                  <b>{ct(`style_${s}`)}</b>
                  <small>{ct(`style_${s}_hint`)}</small>
                </span>
              </label>
            ))}
          </div>
          <div className="cx-grid">
            <Field name="color">
              <input
                type="color"
                value={branding.color || DEFAULT_COLOR}
                onChange={(e) => brand("color", e.target.value)}
              />
            </Field>
            <Field name="accent">
              <input
                type="color"
                value={design.accent || branding.color || DEFAULT_COLOR}
                onChange={(e) => look("accent", e.target.value)}
              />
            </Field>
          </div>
          <div className="dd-swatches">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`${ct("color")} ${c}`}
                aria-pressed={branding.color === c}
                style={{ background: c }}
                onClick={() => brand("color", c)}
              />
            ))}
          </div>
        </fieldset>

        <fieldset className="dd-group">
          <legend>{ct("identity")}</legend>
          <Field name="logo" hint="logoHint">
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) =>
                pick(e, async (f) => brand("logo", await fitLogo(f)))
              }
            />
          </Field>
          {branding.logo && (
            <button
              type="button"
              className="px-btn px-btn-secondary"
              onClick={() => brand("logo", "")}
            >
              {ct("removeLogo")}
            </button>
          )}
          {text(
            "tagline",
            design.tagline,
            (v) => look("tagline", v),
            240,
            "taglineHint",
          )}
          {text(
            "secondName",
            design.secondName,
            (v) => look("secondName", v),
            120,
            "secondNameHint",
          )}
          {["address", "phone", "email", "nif", "rccm"].map((k) =>
            text(
              k,
              branding[k],
              (v) => brand(k, v),
              { address: 1000, email: 254 }[k] ?? 100,
            ),
          )}
          <Field name="photos" hint="photosHint">
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={design.photos.length >= 3}
              onChange={(e) =>
                pick(e, async (f) => {
                  const photo = await fitPhoto(f);
                  update((b) => {
                    const d = b.branding.design;
                    return {
                      ...b,
                      branding: {
                        ...b.branding,
                        design: {
                          ...d,
                          photos: [...d.photos, photo].slice(0, 3),
                        },
                      },
                    };
                  });
                })
              }
            />
          </Field>
          {design.photos.length > 0 && (
            <div className="dd-photos">
              {design.photos.map((src, n) => (
                <button
                  key={n}
                  type="button"
                  aria-label={`${ct("remove")} ${n + 1}`}
                  onClick={() =>
                    look(
                      "photos",
                      design.photos.filter((_, i) => i !== n),
                    )
                  }
                >
                  <img src={src} alt="" /> <span>{ct("remove")}</span>
                </button>
              ))}
            </div>
          )}
        </fieldset>

        <fieldset className="dd-group">
          <legend>{ct("wording")}</legend>
          <label className="dd-check">
            <input
              type="checkbox"
              checked={design.amountInWords !== false}
              onChange={(e) => look("amountInWords", e.target.checked)}
            />
            {ct("amountInWords")}
          </label>
          <div className="cx-grid">
            {text(
              "signatureLeft",
              design.signatureLeft,
              (v) => look("signatureLeft", v),
              60,
              "signatureLeftHint",
            )}
            {text(
              "signatureRight",
              design.signatureRight,
              (v) => look("signatureRight", v),
              60,
            )}
            {text("signer", design.signer, (v) => look("signer", v), 80)}
            {text(
              "quantityLabel",
              design.quantityLabel,
              (v) => look("quantityLabel", v),
              30,
              "quantityLabelHint",
            )}
          </div>
          {text("message", design.message, (v) => look("message", v), 160)}
          <div className="cx-grid">
            {[0, 1, 2].map((n) => (
              <label className="cx-field" key={n}>
                <span>
                  {ct("extraField")} {n + 1}
                </span>
                <input
                  maxLength={40}
                  value={design.fields[n] ?? ""}
                  onChange={(e) =>
                    look(
                      "fields",
                      [0, 1, 2].map((i) =>
                        i === n ? e.target.value : (design.fields[i] ?? ""),
                      ),
                    )
                  }
                />
              </label>
            ))}
          </div>
          <small>{ct("extraFieldHint")}</small>
          {text(
            "paymentInstructions",
            branding.paymentInstructions,
            (v) => brand("paymentInstructions", v),
            2000,
          )}
          {text("terms", branding.terms, (v) => brand("terms", v), 4000)}
        </fieldset>

        <fieldset className="dd-group">
          <legend>{ct("printing")}</legend>
          <div className="cx-grid">
            <Field name="formatInvoice">
              <select
                value={body.format}
                onChange={(e) => set("format", e.target.value)}
              >
                <FormatOptions />
              </select>
            </Field>
            <Field name="formatReceipt">
              <select
                value={design.receiptFormat || body.format}
                onChange={(e) => look("receiptFormat", e.target.value)}
              >
                <FormatOptions />
              </select>
            </Field>
            <Field name="language">
              <select
                value={body.language}
                onChange={(e) => set("language", e.target.value)}
              >
                <option value="fr">Français</option>
                <option value="en">English</option>
              </select>
            </Field>
            <Field name="industry">
              <select
                value={body.industry}
                onChange={(e) => set("industry", e.target.value)}
              >
                {Object.keys(config.profiles).map((k) => (
                  <option key={k} value={k}>
                    {ct(`industry_${k}`)}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </fieldset>
        {error && <p role="alert">{error}</p>}
        {saved && <p role="status">{ct("designSaved")}</p>}
        <button
          className="px-btn px-btn-primary"
          disabled={busy || config.readOnly}
        >
          {ct("save")}
        </button>
      </form>
      <section className="dd-preview" aria-label={ct("preview")}>
        <div className="cx-tabs">
          {["invoice", "payment_receipt"].map((k) => (
            <button
              key={k}
              type="button"
              className="px-btn px-btn-secondary"
              aria-pressed={kind === k}
              onClick={() => setKind(k)}
            >
              {config.templates[k][body.language === "fr" ? 1 : 0]}
            </button>
          ))}
        </div>
        <p>{ct("sampleNote")}</p>
        <div className="dd-paper">
          <DocumentPreview document={sample(kind, config, body, company)} />
        </div>
      </section>
    </div>
  );
}
