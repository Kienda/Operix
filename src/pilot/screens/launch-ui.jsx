import React from "react";
import { Field, FormError } from "../ui.jsx";
import { api } from "../api.js";
import { getLocale } from "../i18n.js";
import { lt } from "../launch-i18n.js";
import { gt } from "../guinea-i18n.js";

export const has = (session, permission) =>
  session.permissions.includes(permission);
export const Button = ({ children, ...props }) => (
  <button type="button" className="px-btn px-btn-secondary" {...props}>
    {children}
  </button>
);
export const Input = ({
  name,
  value,
  onChange,
  type = "text",
  required = true,
  ...props
}) => (
  <Field label={lt(name)} required={required}>
    {(p) => (
      <input
        {...p}
        {...props}
        required={required}
        type={type}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
      />
    )}
  </Field>
);
export const Text = ({ name, value, onChange, required = true }) => (
  <Field label={lt(name)} required={required}>
    {(p) => (
      <textarea
        {...p}
        rows={3}
        required={required}
        maxLength={3000}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
      />
    )}
  </Field>
);
export const Select = ({ name, value, onChange, options, required = true }) => (
  <Field label={lt(name)} required={required}>
    {(p) => (
      <select
        {...p}
        required={required}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">—</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    )}
  </Field>
);
export const Check = ({ name, checked, onChange, disabled }) => (
  <label className="lx-check">
    <input
      type="checkbox"
      checked={checked}
      disabled={disabled}
      onChange={(e) => onChange(e.target.checked)}
    />
    {lt(name)}
  </label>
);
export const post = (path, body) => api(path, { method: "POST", body });
export const put = (path, body) => api(path, { method: "PUT", body });
export function useAction() {
  const [error, setError] = React.useState(null),
    [busy, setBusy] = React.useState(false),
    [notice, setNotice] = React.useState("");
  async function run(task, success = "") {
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      const result = await task();
      setNotice(success);
      return result;
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  function clear() {
    setError(null);
    setNotice("");
  }
  return {
    run,
    clear,
    busy,
    error,
    notice,
    messages: (
      <>
        {error && <FormError>{error.message ?? String(error)}</FormError>}
        {notice && <p role="status">{notice}</p>}
      </>
    ),
  };
}
export async function downloadEvidence(path, id) {
  const blob = await api(path, { responseType: "blob" });
  const url = URL.createObjectURL(blob),
    link = document.createElement("a");
  link.href = url;
  link.download = `evidence-${id}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const periods = [1, 6, 12, 24].map((n) => ({
  value: String(n),
  label: String(n),
}));
export const formatMoney = (amount, currency) =>
  `${new Intl.NumberFormat(getLocale(), { maximumFractionDigits: currency === "GNF" ? 0 : 2 }).format(amount)} ${currency}`;
export const statusText = (value) =>
  ["PENDING", "PENDING_VERIFICATION"].includes(value)
    ? lt("pending")
    : value === "VERIFIED"
      ? lt("confirmed")
      : value === "REJECTED"
        ? lt("rejected")
        : gt(value);
