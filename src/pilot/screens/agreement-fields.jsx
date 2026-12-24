import React from "react";
import { Field } from "../ui.jsx";
import { ct } from "../commercial-i18n.js";
import { gt } from "../guinea-i18n.js";
export default function AgreementFields({
  quote,
  setQuote,
  includedFeatures = [],
}) {
  const change = (key, value) => setQuote((q) => ({ ...q, [key]: value }));
  return (
    <>
      <p>{gt("agreementNote")}</p>
      <div className="px-grid-2">
        {[
          "monthlyPrice",
          "discountPercent",
          "extraUsers",
          "extraBranches",
          "promotion",
        ].map((key) => (
          <Field key={key} label={gt(key)}>
            {(p) => (
              <input
                {...p}
                type={key.startsWith("extra") ? "number" : "text"}
                min={0}
                max={key === "extraUsers" ? 10000 : 1000}
                value={quote[key] ?? ""}
                onChange={(e) =>
                  change(
                    key,
                    key.startsWith("extra")
                      ? e.target.value
                        ? Number(e.target.value)
                        : undefined
                      : e.target.value,
                  )
                }
              />
            )}
          </Field>
        ))}
      </div>
      <Field label={gt("enabledModules")}>
        {(p) => (
          <select
            {...p}
            multiple
            value={quote.additionalFeatures ?? []}
            onChange={(e) =>
              change(
                "additionalFeatures",
                [...e.target.selectedOptions].map((o) => o.value),
              )
            }
          >
            {["documents", "sales", "inventory", "projects", "reporting"]
              .filter((k) => !includedFeatures.includes(k))
              .map((k) => (
                <option key={k}>{k}</option>
              ))}
          </select>
        )}
      </Field>
      {(quote.fees ?? []).map((fee, index) => (
        <div className="px-grid-2" key={index}>
          <Field label={gt("feeDescription")} required>
            {(p) => (
              <input
                {...p}
                required
                maxLength={160}
                value={fee.description}
                onChange={(e) =>
                  change(
                    "fees",
                    quote.fees.map((f, i) =>
                      i === index ? { ...f, description: e.target.value } : f,
                    ),
                  )
                }
              />
            )}
          </Field>
          <Field label={gt("feeAmount")} required>
            {(p) => (
              <input
                {...p}
                required
                inputMode="decimal"
                value={fee.amount}
                onChange={(e) =>
                  change(
                    "fees",
                    quote.fees.map((f, i) =>
                      i === index ? { ...f, amount: e.target.value } : f,
                    ),
                  )
                }
              />
            )}
          </Field>
          <label>
            <input
              type="checkbox"
              checked={fee.recurring}
              onChange={(e) =>
                change(
                  "fees",
                  quote.fees.map((f, i) =>
                    i === index ? { ...f, recurring: e.target.checked } : f,
                  ),
                )
              }
            />
            {gt("recurring")}
          </label>
          <button
            type="button"
            className="px-btn px-btn-secondary"
            onClick={() =>
              change(
                "fees",
                quote.fees.filter((_, i) => i !== index),
              )
            }
            aria-label={ct("remove")}
            title={ct("remove")}
          >
            ×
          </button>
        </div>
      ))}
      <button
        type="button"
        className="px-btn px-btn-secondary"
        disabled={(quote.fees?.length ?? 0) >= 20}
        onClick={() =>
          change("fees", [
            ...(quote.fees ?? []),
            { description: "", amount: "", recurring: false },
          ])
        }
      >
        {gt("addFee")}
      </button>
    </>
  );
}
