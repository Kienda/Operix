import React, { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { api } from "../api.js";
import { dt, options } from "../studio-i18n.js";
import { ConfirmDialog, FormError, Notice, StateView, useResource, useToast } from "../ui.jsx";
import { Button, post, put, useAction } from "./launch-ui.jsx";
import { Choices, day, Entry, LANGUAGES, Pages, Pick, ROOT, Toggle } from "./studio-ui.jsx";

const FORMATS = ["A4", "A5", "A6", "DL", "thermal80", "thermal58", "custom"];
const ALIGN = ["left", "center", "right"];
const SIGNERS = ["none", "manager", "director", "cashier", "accountant", "treasurer", "client"];
const COLUMNS = ["index", "description", "unit", "quantity", "unitPrice", "discount", "lineTotal"];
const RENAMABLE = ["description", "unit", "quantity"];
const PAY = ["cash", "orange_money", "mtn_money", "cheque", "transfer", "merchant_code", "card"];
const SALE_REQUIRED = ["meta", "customer", "items", "totals"];
const REQUIRED = {
  quotation: SALE_REQUIRED,
  proforma: SALE_REQUIRED,
  invoice: SALE_REQUIRED,
  payment_receipt: ["meta", "receipt"],
};
const SALE_EXTRAS = ["fields", "photos", "amountWords", "bank", "note", "signatures", "spacer"];
const OPTIONAL = {
  quotation: SALE_EXTRAS,
  proforma: SALE_EXTRAS,
  invoice: [...SALE_EXTRAS, "paymentMethods"],
  payment_receipt: ["photos", "paymentMethods", "bank", "note", "signatures", "spacer"],
};
const MAX_FIELDS = 3;
const NEW_BLOCK = {
  amountWords: { style: "line" },
  paymentMethods: { options: ["cash", "orange_money", "cheque"] },
  bank: {},
  note: { text: "", style: "plain" },
  signatures: { left: "client", right: "manager", stamp: "center", signature: "right" },
  spacer: { mm: 5 },
  photos: { heightMm: 22 },
};
/** Built when added, so that the caption is in the language of the screen. */
const newBlock = (type) =>
  type === "fields"
    ? { type, labels: [dt("fieldDefault")] }
    : { type, ...structuredClone(NEW_BLOCK[type]) };
/** An empty optional text is left out rather than stored. */
const withText = (block, key, value) => {
  const { [key]: _old, ...rest } = block;
  return value ? { ...rest, [key]: value } : rest;
};
const STYLES = {
  meta: ["line", "boxes"],
  customer: ["lines", "box"],
  items: ["grid", "lines", "banded"],
  totals: ["right", "full"],
  amountWords: ["line", "box"],
  receipt: ["lines", "table"],
  note: ["plain", "box", "accent"],
};

/** The server draws every preview, so what is shown is exactly what will be printed. */
export function LivePreview({ kind, layout, brand, language, blank, endpoint = `${ROOT}/preview` }) {
  const [state, setState] = useState({ document: null, error: "" });
  const body = JSON.stringify({ kind, layout, brand, language, blank });
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const drawn = await api(endpoint, {
          method: "POST",
          body: JSON.parse(body),
          signal: controller.signal,
        });
        setState({ document: drawn, error: "" });
      } catch (e) {
        if (!controller.signal.aborted) setState((s) => ({ ...s, error: e.message }));
      }
    }, 350);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [body, endpoint]);
  return (
    <>
      {state.error && <FormError>{state.error}</FormError>}
      {state.document ? (
        <Pages document={state.document} label={dt("preview")} />
      ) : (
        !state.error && <div className="ds-pages" aria-busy="true" />
      )}
    </>
  );
}

const Section = ({ title, open, children }) => (
  <details className="ds-section" open={open}>
    <summary>{title}</summary>
    <div>{children}</div>
  </details>
);
function ThemeColor({ label, value, onChange }) {
  return (
    <div className="ds-color">
      <Toggle
        label={`${label} : ${dt("brandColor")}`}
        checked={value === "brand"}
        onChange={(on) => onChange(on ? "brand" : "#03858E")}
      />
      {value !== "brand" && (
        <input
          type="color"
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </div>
  );
}
const numeric = (value, fallback) => {
  const n = Number(value);
  return value !== "" && Number.isFinite(n) ? n : fallback;
};
const NumberEntry = ({ label, value, onChange, ...props }) => {
  // Local text so that the field can be emptied while typing.
  const [text, setText] = useState(String(value));
  useEffect(() => setText((t) => (Number(t) === value ? t : String(value))), [value]);
  return (
    <Entry
      {...props}
      label={label}
      type="number"
      value={text}
      onChange={(v) => {
        setText(v);
        onChange(numeric(v, value));
      }}
    />
  );
};

function BlockFields({ block, change, advanced, thermal }) {
  const set = (key, value) => change({ ...block, [key]: value });
  return (
    <>
      {STYLES[block.type] && (
        <Pick
          label={dt("style")}
          value={block.style}
          onChange={(v) => set("style", v)}
          options={options("style", STYLES[block.type])}
        />
      )}
      {["customer", "receipt"].includes(block.type) && (
        <Choices
          legend={dt("fields")}
          values={block.fields}
          onChange={(v) => set("fields", v)}
          options={options(
            "field",
            block.type === "customer"
              ? ["address", "phone", "email"]
              : ["address", "phone", "reference", "purpose"],
          )}
        />
      )}
      {block.type === "items" && (
        <>
          <Choices
            legend={dt("columns")}
            values={block.columns.map((c) => c.key)}
            onChange={(keys) =>
              set(
                "columns",
                COLUMNS.filter(
                  (k) => keys.includes(k) || ["description", "lineTotal"].includes(k),
                ).map((k) => block.columns.find((c) => c.key === k) ?? { key: k }),
              )
            }
            options={options("column", COLUMNS)}
          />
          <small className="px-muted">{dt("columnsHint")}</small>
          {!thermal && (
            <Toggle
              label={dt("fillRows")}
              checked={!!block.fill}
              onChange={(on) => change(withText(block, "fill", on))}
            />
          )}
          {advanced &&
            block.columns
              .filter((c) => RENAMABLE.includes(c.key))
              .map((c) => (
                <Entry
                  key={c.key}
                  label={dt("columnLabel", { name: dt(`column.${c.key}`) })}
                  maxLength={24}
                  value={c.label}
                  onChange={(label) =>
                    set(
                      "columns",
                      block.columns.map((other) =>
                        other.key === c.key
                          ? label
                            ? { key: c.key, label }
                            : { key: c.key }
                          : other,
                      ),
                    )
                  }
                />
              ))}
        </>
      )}
      {block.type === "paymentMethods" && (
        <Choices
          legend={dt("block.paymentMethods")}
          values={block.options}
          onChange={(v) => v.length && set("options", v)}
          options={options("pay", PAY)}
        />
      )}
      {block.type === "note" && (
        <Entry
          label={dt("noteText")}
          multiline
          maxLength={400}
          value={block.text}
          onChange={(v) => set("text", v)}
        />
      )}
      {block.type === "fields" && (
        <>
          {block.labels.map((caption, i) => (
            <div className="ds-row ds-field-row" key={i}>
              <div className="ds-grow">
                <Entry
                  label={dt("fieldCaption", { n: i + 1 })}
                  maxLength={40}
                  required
                  value={caption}
                  onChange={(v) =>
                    set(
                      "labels",
                      block.labels.map((c, n) => (n === i ? v : c)),
                    )
                  }
                />
              </div>
              {block.labels.length > 1 && (
                <button
                  type="button"
                  className="px-icon-btn"
                  aria-label={dt("removeField", { n: i + 1 })}
                  onClick={() =>
                    set(
                      "labels",
                      block.labels.filter((_, n) => n !== i),
                    )
                  }
                >
                  <Trash2 aria-hidden="true" />
                </button>
              )}
            </div>
          ))}
          {block.labels.length < MAX_FIELDS && (
            <div>
              <Button onClick={() => set("labels", [...block.labels, ""])}>{dt("addField")}</Button>
            </div>
          )}
          <small className="px-muted">{dt("fieldsHint")}</small>
        </>
      )}
      {block.type === "photos" && (
        <>
          <NumberEntry
            label={dt("photoHeight")}
            min={12}
            max={45}
            value={block.heightMm}
            onChange={(v) => set("heightMm", v)}
          />
          <small className="px-muted">{dt("photosHint")}</small>
        </>
      )}
      {block.type === "spacer" && (
        <NumberEntry
          label={dt("spacerMm")}
          min={2}
          max={40}
          value={block.mm}
          onChange={(v) => set("mm", v)}
        />
      )}
      {block.type === "signatures" && (
        <div className="ds-pair">
          {["left", "right"].map((side) => (
            <Pick
              key={side}
              label={dt(`${side}Signer`)}
              value={block[side] ?? "none"}
              onChange={(v) => set(side, v === "none" ? null : v)}
              options={options("signer", SIGNERS)}
            />
          ))}
          <Pick
            label={dt("stampPlace")}
            value={block.stamp}
            onChange={(v) => set("stamp", v)}
            options={options("align", ALIGN)}
          />
          <Pick
            label={dt("signaturePlace")}
            value={block.signature}
            onChange={(v) => set("signature", v)}
            options={options("align", ["left", "right"])}
          />
          {["left", "right"].flatMap((side) =>
            block[side]
              ? [
                  <Entry
                    key={`${side}Label`}
                    label={dt(`${side}Label`)}
                    maxLength={60}
                    value={block[`${side}Label`] ?? ""}
                    onChange={(v) => change(withText(block, `${side}Label`, v))}
                  />,
                  <Entry
                    key={`${side}Name`}
                    label={dt(`${side}Name`)}
                    maxLength={80}
                    value={block[`${side}Name`] ?? ""}
                    onChange={(v) => change(withText(block, `${side}Name`, v))}
                  />,
                ]
              : [],
          )}
        </div>
      )}
    </>
  );
}

/** Edits a validated structure, never markup. Used for company and for GHT templates. */
export function LayoutForm({ kind, layout, onChange, advanced = true }) {
  const part = (key) => (field, value) =>
    onChange({ ...layout, [key]: { ...layout[key], [field]: value } });
  const page = part("page"),
    theme = part("theme"),
    header = part("header"),
    title = part("title"),
    footer = part("footer"),
    watermark = part("watermark");
  const thermal = layout.page.format.startsWith("thermal");
  const setFormat = (format) => {
    const { widthMm: _w, heightMm: _h, ...rest } = layout.page;
    const roll = format.startsWith("thermal");
    onChange({
      ...layout,
      page: {
        ...rest,
        format,
        ...(format === "custom" ? { widthMm: 150, heightMm: 210 } : {}),
        ...(roll
          ? { orientation: "portrait", copies: 1, marginMm: Math.min(rest.marginMm, 3) }
          : { marginMm: Math.max(rest.marginMm, 5) }),
      },
    });
  };
  const blocks = (list) => onChange({ ...layout, blocks: list });
  const move = (i, by) => {
    const list = [...layout.blocks];
    [list[i], list[i + by]] = [list[i + by], list[i]];
    blocks(list);
  };
  const present = layout.blocks.map((b) => b.type);
  const addable = OPTIONAL[kind].filter(
    (type) =>
      type === "spacer" ||
      !present.includes(type) ||
      (type === "note" && advanced),
  );
  return (
    <div className="ds-controls">
      <Section title={dt("secTheme")} open>
        <ThemeColor
          label={dt("primaryColor")}
          value={layout.theme.primary}
          onChange={(v) => theme("primary", v)}
        />
        <ThemeColor
          label={dt("secondaryColor")}
          value={layout.theme.secondary}
          onChange={(v) => theme("secondary", v)}
        />
        <div className="ds-pair">
          <Pick
            label={dt("font")}
            value={layout.theme.font}
            onChange={(v) => theme("font", v)}
            options={options("font", ["sans", "modern", "serif"])}
          />
          <Pick
            label={dt("fontScale")}
            value={String(layout.theme.fontScale)}
            onChange={(v) => theme("fontScale", Number(v))}
            options={[...new Set([0.85, 0.9, 1, 1.1, 1.25, layout.theme.fontScale])]
              .sort()
              .map((v) => ({ value: String(v), label: `${Math.round(v * 100)} %` }))}
          />
          <Pick
            label={dt("border")}
            value={layout.theme.border}
            onChange={(v) => theme("border", v)}
            options={options("border", ["none", "frame", "rounded"])}
          />
          <Pick
            label={dt("density")}
            value={layout.theme.density}
            onChange={(v) => theme("density", v)}
            options={options("density", ["compact", "normal", "relaxed"])}
          />
        </div>
      </Section>
      <Section title={dt("secPage")}>
        <div className="ds-pair">
          <Pick
            label={dt("format")}
            value={layout.page.format}
            onChange={setFormat}
            options={options("format", FORMATS).map((o) => ({
              ...o,
              disabled: o.value === "custom" && !advanced,
            }))}
          />
          <Pick
            label={dt("orientation")}
            value={layout.page.orientation}
            disabled={thermal}
            onChange={(v) =>
              onChange({
                ...layout,
                page: {
                  ...layout.page,
                  orientation: v,
                  copies: v === "landscape" ? Math.min(2, layout.page.copies) : layout.page.copies,
                },
              })
            }
            options={["portrait", "landscape"].map((v) => ({ value: v, label: dt(v) }))}
          />
          {layout.page.format === "custom" && (
            <>
              <NumberEntry
                label={dt("widthMm")}
                min={58}
                max={297}
                value={layout.page.widthMm}
                onChange={(v) => page("widthMm", v)}
              />
              <NumberEntry
                label={dt("heightMm")}
                min={60}
                max={420}
                value={layout.page.heightMm}
                onChange={(v) => page("heightMm", v)}
              />
            </>
          )}
          <NumberEntry
            label={dt("marginMm")}
            min={thermal ? 2 : 5}
            max={30}
            value={layout.page.marginMm}
            onChange={(v) => page("marginMm", v)}
          />
          {!thermal && (
            <Pick
              label={dt("copies")}
              value={String(layout.page.copies)}
              disabled={!advanced}
              onChange={(v) => page("copies", Number(v))}
              options={(layout.page.orientation === "landscape" ? [1, 2] : [1, 2, 3, 4]).map(
                (v) => ({ value: String(v), label: String(v) }),
              )}
            />
          )}
        </div>
      </Section>
      <Section title={dt("secHeader")}>
        <div className="ds-pair">
          <Pick
            label={dt("headerStyle")}
            value={layout.header.style}
            onChange={(v) => header("style", v)}
            options={options("header", ["classic", "split", "centered", "boxed"])}
          />
          <Pick
            label={dt("logo")}
            value={layout.header.logo}
            onChange={(v) => header("logo", v)}
            options={options("align", [...ALIGN, "none"])}
          />
          <NumberEntry
            label={dt("logoMm")}
            min={8}
            max={45}
            value={layout.header.logoMm}
            onChange={(v) => header("logoMm", v)}
          />
        </div>
        {["showSlogan", "showContacts", "showTaxIds", "showArabic", "showSecondaryLogo"].map(
          (key) => (
            <Toggle
              key={key}
              label={dt(key)}
              checked={layout.header[key]}
              disabled={key === "showTaxIds" && kind === "invoice"}
              onChange={(v) => header(key, v)}
            />
          ),
        )}
      </Section>
      <Section title={dt("secTitle")}>
        <div className="ds-pair">
          <Pick
            label={dt("titleStyle")}
            value={layout.title.style}
            onChange={(v) => title("style", v)}
            options={options("title", ["band", "pill", "underlined", "plain"])}
          />
          <Pick
            label={dt("alignment")}
            value={layout.title.align}
            onChange={(v) => title("align", v)}
            options={options("align", ALIGN)}
          />
        </div>
      </Section>
      <Section title={dt("secBlocks")} open>
        <p className="px-muted">{dt("protectedNote")}</p>
        {layout.blocks.map((block, i) => {
          const name = dt(`block.${block.type}`);
          const required = REQUIRED[kind].includes(block.type);
          return (
            <div className="ds-block" key={i}>
              <div className="ds-block-head">
                <b>{name}</b>
                {required && <small>{dt("requiredBlock")}</small>}
                <button
                  type="button"
                  className="px-icon-btn"
                  disabled={i === 0}
                  aria-label={dt("moveUp", { name })}
                  onClick={() => move(i, -1)}
                >
                  <ArrowUp aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="px-icon-btn"
                  disabled={i === layout.blocks.length - 1}
                  aria-label={dt("moveDown", { name })}
                  onClick={() => move(i, 1)}
                >
                  <ArrowDown aria-hidden="true" />
                </button>
                {!required && (
                  <button
                    type="button"
                    className="px-icon-btn"
                    aria-label={dt("remove", { name })}
                    onClick={() => blocks(layout.blocks.filter((_, n) => n !== i))}
                  >
                    <Trash2 aria-hidden="true" />
                  </button>
                )}
              </div>
              {block.type !== "bank" && (
                <BlockFields
                  block={block}
                  advanced={advanced}
                  thermal={thermal}
                  change={(next) => blocks(layout.blocks.map((b, n) => (n === i ? next : b)))}
                />
              )}
            </div>
          );
        })}
        {layout.blocks.length < 16 && (
          <Pick
            label={dt("addBlock")}
            value=""
            onChange={(type) =>
              type && blocks([...layout.blocks, newBlock(type)])
            }
            options={[{ value: "", label: "—" }, ...options("block", addable)]}
          />
        )}
      </Section>
      <Section title={dt("secFooter")}>
        <Entry
          label={dt("footerText")}
          maxLength={300}
          value={layout.footer.text}
          onChange={(v) => footer("text", v)}
        />
        <Toggle
          label={dt("showTerms")}
          checked={layout.footer.showTerms}
          onChange={(v) => footer("showTerms", v)}
        />
        <Toggle
          label={dt("showPageNumbers")}
          checked={layout.footer.showPageNumbers}
          onChange={(v) => footer("showPageNumbers", v)}
        />
        <Pick
          label={dt("watermark")}
          value={layout.watermark.mode}
          disabled={!advanced}
          onChange={(v) => watermark("mode", v)}
          options={options("watermark", ["none", "text", "logo"])}
        />
      </Section>
    </div>
  );
}

/** Warns before losing what was typed; the pilot router has no navigation guard. */
function useUnsaved(dirty) {
  useEffect(() => {
    if (!dirty) return;
    const warn = (e) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
}

export function TemplateEditor({
  template,
  policy,
  defaultLanguage = "fr",
  path = `${ROOT}/templates/${template.id}`,
  previewEndpoint,
  extra = {},
  global = false,
  onSaved,
}) {
  const toast = useToast();
  const [saved, setSaved] = useState(template),
    [name, setName] = useState(template.name),
    [layout, setLayout] = useState(template.draft),
    [language, setLanguage] = useState(defaultLanguage),
    [blank, setBlank] = useState(false),
    [confirm, setConfirm] = useState(false);
  const action = useAction();
  const versions = useResource(
    () => (global ? Promise.resolve([]) : api(`${path}/versions`)),
    [path, saved.currentVersion],
  );
  const dirty =
    name !== saved.name || JSON.stringify(layout) !== JSON.stringify(saved.draft);
  useUnsaved(dirty);
  const apply = (row) => {
    setSaved(row);
    setName(row.name);
    setLayout(row.draft);
    onSaved?.(row);
  };
  const save = async () => {
    const row = await put(path, { name, revision: saved.revision, layout, ...extra });
    apply(row);
    return row;
  };
  const publish = () =>
    action.run(async () => {
      if (dirty) await save();
      apply(await post(`${path}/publish`, {}));
      toast(dt("publishedDone"));
    });
  const restore = async (version) => {
    apply(await post(`${path}/restore`, version ? { version } : {}));
    toast(dt("saved"));
  };
  const advanced = policy?.advancedLayout ?? true;
  return (
    <div className="ds-stack">
      <div className="px-card ds-panel">
        <div className="ds-row">
          <div className="ds-grow">
            <Entry
              label={dt("templateName")}
              value={name}
              onChange={setName}
              maxLength={120}
              required
            />
          </div>
          <span className={`px-badge px-badge-${saved.currentVersion ? "green" : "gray"}`}>
            {saved.currentVersion
              ? `${dt("published")} · ${dt("version", { n: saved.currentVersion })}`
              : dt("draft")}
          </span>
          <Button
            disabled={action.busy || !dirty || !name.trim()}
            onClick={() =>
              action.run(async () => {
                await save();
                toast(dt("saved"));
              })
            }
          >
            {dt("save")}
          </Button>
          <button
            type="button"
            className="px-btn px-btn-primary"
            disabled={action.busy || !name.trim()}
            onClick={publish}
          >
            {dt("publish")}
          </button>
        </div>
        <p className="px-muted" role="status">
          {dirty ? `${dt("unsaved")} · ` : ""}
          {dt("publishHint")}
        </p>
        {action.messages}
        {!advanced && <Notice>{dt("advancedNote")}</Notice>}
      </div>
      <div className="ds-editor">
        <div className="ds-controls">
          <LayoutForm
            kind={saved.kind}
            layout={layout}
            onChange={setLayout}
            advanced={advanced}
          />
          {!global && (
            <Section title={dt("versions")}>
              <StateView resource={versions}>
                {(rows) =>
                  rows.map((v) => (
                    <div className="ds-row" key={v.version}>
                      <span className="ds-grow">
                        {dt("version", { n: v.version })} ·{" "}
                        {day(v.createdAt)} · {v.createdBy}
                      </span>
                      <Button
                        disabled={action.busy}
                        onClick={() => action.run(() => restore(v.version))}
                      >
                        {dt("restoreVersion")}
                      </Button>
                    </div>
                  ))
                }
              </StateView>
              <Button onClick={() => setConfirm(true)}>{dt("restoreDefault")}</Button>
            </Section>
          )}
        </div>
        <section className="ds-editor-preview" aria-label={dt("preview")}>
          <div className="ds-row">
            <Pick
              label={dt("previewLanguage")}
              value={language}
              onChange={setLanguage}
              options={options("lang", LANGUAGES)}
            />
            {!global && <Toggle label={dt("showBlank")} checked={blank} onChange={setBlank} />}
          </div>
          <LivePreview
            kind={saved.kind}
            layout={layout}
            language={language}
            blank={global ? undefined : blank}
            endpoint={previewEndpoint}
          />
          <small className="px-muted">{dt("sample")}</small>
        </section>
      </div>
      {confirm && (
        <ConfirmDialog
          title={dt("restoreDefault")}
          body={dt("restoreConfirm")}
          confirmLabel={dt("restoreDefault")}
          onConfirm={() => restore()}
          onClose={() => setConfirm(false)}
        />
      )}
    </div>
  );
}
