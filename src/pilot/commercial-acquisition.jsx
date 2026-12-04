import React, { useState } from "react";
import { api } from "./api.js";
import { gt } from "./guinea-i18n.js";
import { getLanguage } from "./i18n.js";
import { Field, StateView, useResource } from "./ui.jsx";

const planKeys = ["starter", "professional", "business", "enterprise"];
export function CommercialOffers({ onRequest }) {
  const catalog = useResource(() => api("/public/commercial/catalog"), []);
  return (
    <section id="px-lp-plans" className="px-lp-section" tabIndex={-1}>
      <div className="px-lp-wrap">
        <div className="px-lp-section-head">
          <h2>{gt("plans")}</h2>
          <p>{gt("restricted")}</p>
        </div>
        <div className="gx-plans">
          {planKeys.map((key, index) => {
            const plan = catalog.data?.plans.find((p) => p.key === key);
            return (
              <article
                key={key}
                className={`gx-plan ${key === "professional" ? "gx-recommended" : ""}`}
              >
                {key === "professional" && (
                  <span className="gx-badge">{gt("recommended")}</span>
                )}
                <h3>{key[0].toUpperCase() + key.slice(1)}</h3>
                <p className="gx-price">
                  {catalog.data?.publicPricingEnabled && plan?.monthlyPrice ? (
                    <>
                      {key === "enterprise" && `${gt("from")} `}
                      {new Intl.NumberFormat(
                        getLanguage() === "fr" ? "fr-GN" : "en-GN",
                      ).format(plan.monthlyPrice)}{" "}
                      GNF {gt("perMonth")}
                    </>
                  ) : (
                    gt(key === "enterprise" ? "customQuote" : "onRequest")
                  )}
                </p>
                <p>{gt(key)}</p>
                <strong>
                  {index === 3 ||
                  plan?.users === null ||
                  plan?.establishments === null
                    ? gt("customLimits")
                    : `${plan?.users ?? [2, 5, 15][index]} ${gt("users")} · ${plan?.establishments ?? [1, 1, 3][index]} ${gt((plan?.establishments ?? [1, 1, 3][index]) === 1 ? "branch" : "branches")}`}
                </strong>
                <button
                  className={`px-btn ${key === "professional" ? "px-btn-primary" : "px-btn-secondary"}`}
                  onClick={() => onRequest("QUOTE", key)}
                >
                  {gt("quote")}
                </button>
              </article>
            );
          })}
        </div>
        <p>{gt("optional")}</p>
        <p className="px-lp-note">{gt("planned")}</p>
      </div>
    </section>
  );
}
export function InquiryForm({
  selection,
  onReceived,
  upgrade = false,
  companyName = "",
}) {
  const [form, setForm] = useState({
      requestId: crypto.randomUUID(),
      kind: upgrade ? "UPGRADE" : selection.kind,
      plan: selection.plan,
      company: companyName,
      contact: "",
      telephone: "",
      email: "",
      industry: "general",
      companySize: "MICRO",
      employees: 1,
      establishments: 1,
      functionalities: "",
      message: "",
    }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(null),
    [sent, setSent] = useState(false);
  const change = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const field = (key, type = "text", required = true) => (
    <Field key={key} label={gt(key)} required={required}>
      {(p) => (
        <input
          {...p}
          required={required}
          type={type}
          value={form[key]}
          maxLength={key === "email" ? 254 : key === "telephone" ? 40 : 120}
          min={type === "number" ? 1 : undefined}
          max={type === "number" ? 10000 : undefined}
          onChange={(e) =>
            change(
              key,
              type === "number" ? Number(e.target.value) : e.target.value,
            )
          }
        />
      )}
    </Field>
  );
  const select = (key, options) => (
    <Field label={gt(key)} required>
      {(p) => (
        <select
          {...p}
          required
          value={form[key]}
          onChange={(e) => change(key, e.target.value)}
        >
          {options.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
  if (sent)
    return (
      <p role="status" className="gx-success">
        {gt("sent")}
      </p>
    );
  return (
    <form
      className="gx-inquiry"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await api(
            upgrade
              ? "/billing/upgrade-requests"
              : "/public/commercial/inquiries",
            {
              method: "POST",
              body: {
                ...form,
                language: getLanguage(),
                functionalities: form.functionalities
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean),
              },
            },
          );
          setSent(true);
          onReceived?.();
        } catch (err) {
          setError(err.message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <p>{gt("formIntro")}</p>
      <p>{gt("required")}</p>
      <div className="px-grid-2">
        {!upgrade &&
          select("kind", [
            ["QUOTE", gt("quote")],
            ["DEMO", gt("demo")],
          ])}
        {field("company")}
        {field("contact")}
        {field("telephone", "tel")}
        {field("email", "email")}
        {select(
          "industry",
          [
            "general",
            "retail",
            "wholesale",
            "construction",
            "logistics",
            "real_estate",
            "education",
            "printing",
            "digital_agency",
            "other",
          ].map((k) => [k, gt(k)]),
        )}
        {select(
          "companySize",
          ["MICRO", "SMALL", "MEDIUM", "LARGE"].map((k) => [
            k,
            gt(k.toLowerCase()),
          ]),
        )}
        {field("employees", "number")}
        {field("establishments", "number")}
        {select(
          "plan",
          [...planKeys, "custom"].map((k) => [
            k,
            k === "custom"
              ? gt("customQuote")
              : k[0].toUpperCase() + k.slice(1),
          ]),
        )}
      </div>
      <Field label={gt("functionalities")} required>
        {(p) => (
          <textarea
            {...p}
            required
            maxLength={1000}
            value={form.functionalities}
            onChange={(e) => change("functionalities", e.target.value)}
          />
        )}
      </Field>
      <Field label={gt("message")}>
        {(p) => (
          <textarea
            {...p}
            maxLength={2000}
            value={form.message}
            onChange={(e) => change("message", e.target.value)}
          />
        )}
      </Field>
      {error && <p role="alert">{error}</p>}
      <button className="px-btn px-btn-primary" disabled={busy}>
        {gt(busy ? "sending" : "send")}
      </button>
    </form>
  );
}
export function GuineaCommercialAdmin() {
  const resource = useResource(
      () => api("/platform/launch/commercial/leads"),
      [],
    ),
    [error, setError] = useState("");
  const stages = [
    "NEW",
    "CONTACTED",
    "DEMO_SCHEDULED",
    "OFFER_SUBMITTED",
    "NEGOTIATION",
    "CONVERTED",
    "LOST",
  ];
  return (
    <>
      <h2>{gt("leads")}</h2>
      {error && <p role="alert">{error}</p>}
      <StateView resource={resource}>
        {(rows) => (
          <div className="lx-records">
            {rows.length === 0 && <p>—</p>}
            {rows.map((row) => (
              <article className="lx-record" key={row.id}>
                <h3>{row.name}</h3>
                <p>
                  {row.data.contact} · {row.data.telephone} · {row.data.email}
                </p>
                <p>
                  {row.data.industry} · {row.data.employees} /{" "}
                  {row.data.establishments} · {row.data.plan}
                </p>
                <p>{row.data.functionalities.join(", ")}</p>
                <p>{row.data.message}</p>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const fields = new FormData(e.currentTarget);
                    try {
                      await api(`/platform/launch/commercial/leads/${row.id}`, {
                        method: "PUT",
                        body: {
                          stage: fields.get("stage"),
                          reason: fields.get("reason"),
                        },
                      });
                      resource.reload();
                    } catch (err) {
                      setError(err.message);
                    }
                  }}
                >
                  <Field label={gt("stage")}>
                    {(p) => (
                      <select {...p} name="stage" defaultValue={row.data.stage}>
                        {stages.map((k) => (
                          <option key={k} value={k}>
                            {gt(k)}
                          </option>
                        ))}
                      </select>
                    )}
                  </Field>
                  <input
                    name="reason"
                    required
                    minLength={3}
                    maxLength={1000}
                    aria-label={gt("message")}
                  />
                  <button className="px-btn px-btn-secondary">
                    {gt("send")}
                  </button>
                </form>
              </article>
            ))}
          </div>
        )}
      </StateView>
    </>
  );
}
export function CommercialPolicy() {
  const resource = useResource(
    () => api("/platform/launch/commercial/policy"),
    [],
  );
  return (
    <StateView resource={resource}>
      {(initial) => <PolicyForm initial={initial} />}
    </StateView>
  );
}
function PolicyForm({ initial }) {
  const [form, setForm] = useState(initial),
    [error, setError] = useState(""),
    [saved, setSaved] = useState(false),
    [delivery, setDelivery] = useState(null),
    [running, setRunning] = useState(false);
  return (
    <form
      className="px-card"
      onSubmit={async (e) => {
        e.preventDefault();
        setError("");
        try {
          await api("/platform/launch/commercial/policy", {
            method: "PUT",
            body: form,
          });
          setSaved(true);
        } catch (err) {
          setError(err.message);
        }
      }}
    >
      <h2>{gt("policy")}</h2>
      <button
        type="button"
        className="px-btn px-btn-secondary"
        disabled={running}
        onClick={async () => {
          setRunning(true);
          try {
            setDelivery(
              await api("/platform/launch/commercial/reminders/run", {
                method: "POST",
                body: {},
              }),
            );
            setError("");
          } catch (err) {
            setError(err.message);
          } finally {
            setRunning(false);
          }
        }}
      >
        {gt("runReminders")}
      </button>
      {delivery && (
        <p role="status">
          {gt("notifications")}: {delivery.generated ?? 0} · {gt("email")}:{" "}
          {delivery.sent ?? 0}
        </p>
      )}
      {["publicPricingEnabled", "emailEnabled"].map((k) => (
        <label key={k}>
          <input
            type="checkbox"
            checked={form[k]}
            onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.checked }))}
          />
          {gt(k === "publicPricingEnabled" ? "publicPricing" : k)}
        </label>
      ))}
      <div className="px-grid-2">
        {[
          "additionalUserMonthly",
          "additionalBranchMonthly",
          "additionalModuleMonthly",
          "annualDiscountPercent",
          "trialDays",
          "graceDays",
          "supportEmail",
          "reminderDays",
        ].map((k) => (
          <Field key={k} label={gt(k)}>
            {(p) => (
              <input
                {...p}
                type={
                  ["trialDays", "graceDays"].includes(k) ? "number" : "text"
                }
                value={Array.isArray(form[k]) ? form[k].join(",") : form[k]}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    [k]:
                      k === "reminderDays"
                        ? e.target.value.split(",").map(Number)
                        : ["trialDays", "graceDays"].includes(k)
                          ? Number(e.target.value)
                          : e.target.value,
                  }))
                }
              />
            )}
          </Field>
        ))}
      </div>
      <Field label={gt("message")} required>
        {(p) => (
          <input
            {...p}
            required
            minLength={5}
            maxLength={1000}
            onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))}
          />
        )}
      </Field>
      {error && <p role="alert">{error}</p>}
      {saved && <p role="status">✓</p>}
      <button className="px-btn px-btn-primary">{gt("send")}</button>
    </form>
  );
}
