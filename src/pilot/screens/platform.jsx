import React, { useState } from "react";
import { api } from "../api.js";
import { t } from "../i18n.js";
import { lt } from "../launch-i18n.js";
import { PageHeader, StateView, useResource, ColorInput, Field } from "../ui.jsx";
import { DocumentPreview } from "./document-preview.jsx";
import {
  Button,
  Check,
  Input,
  Select,
  Text,
  has,
  post,
  put,
  useAction,
  downloadEvidence,
  formatMoney,
  statusText,
} from "./launch-ui.jsx";
import "./launch.css";
import { gt } from "../guinea-i18n.js";
import { st } from "../system-i18n.js";
import {
  CommercialPolicy,
  GuineaCommercialAdmin,
} from "../commercial-acquisition.jsx";
import AgreementFields from "./agreement-fields.jsx";
import ExpiryControls from "./expiry-controls.jsx";
import AgreementInvoices from "./agreement-invoices.jsx";
import StudioAdmin, { PlanStudioFields } from "./studio-admin.jsx";
import { dt } from "../studio-i18n.js";
const root = "/platform/launch";
const SECTIONS = [
  ["companies", "platform.organizations.view"],
  ["plans", "platform.plans.manage"],
  ["documents", "platform.plans.manage"],
  ["payments", "platform.billing.view"],
  ["collections", "platform.collections.view_own"],
  ["agents", "platform.admins.manage"],
  ["features", "platform.entitlements.manage"],
  ["revenue", "platform.billing.view"],
  ["audit", "platform.billing.view"],
  ["settings", "platform.billing.configure"],
  ["policy", "platform.billing.configure"],
  ["leads", "platform.organizations.view"],
];

export default function Platform({ session }) {
  const sections = SECTIONS.filter(([, permission]) =>
    has(session, permission),
  );
  const [section, setSection] = useState(sections[0]?.[0]),
    [doc, setDoc] = useState(null);
  const action = useAction();
  const preview = (path) => action.run(async () => setDoc(await api(path)));
  return (
    <>
      <PageHeader
        title={lt("platform")}
        description={lt("launchDescription")}
      />
      <div className="lx-tabs">
        {has(session, "platform.health.view") && <a className="px-btn px-btn-secondary" href="/admin/system">{st("title")}</a>}
        {sections.map(([key]) => (
          <Button
            key={key}
            aria-pressed={section === key}
            onClick={() => {
              setSection(key);
              setDoc(null);
            }}
          >
            {key === "documents"
              ? dt("adminTitle")
              : ["policy", "leads"].includes(key)
                ? gt(key)
                : lt(key)}
          </Button>
        ))}
      </div>
      {action.messages}
      {doc ? (
        <>
          <div className="lx-tabs">
            <Button onClick={() => setDoc(null)}>{lt("close")}</Button>
            <Button onClick={() => window.print()}>{lt("print")}</Button>
          </div>
          <DocumentPreview document={doc} />
        </>
      ) : section === "policy" ? (
        <CommercialPolicy />
      ) : section === "leads" ? (
        <GuineaCommercialAdmin />
      ) : section === "companies" ? (
        <Companies session={session} preview={preview} />
      ) : section === "plans" ? (
        <Plans />
      ) : section === "documents" ? (
        <StudioAdmin />
      ) : section === "payments" ? (
        <Payments session={session} preview={preview} />
      ) : section === "collections" ? (
        <Collections session={session} preview={preview} />
      ) : section === "agents" ? (
        <Agents />
      ) : section === "features" ? (
        <Features session={session} />
      ) : section === "revenue" ? (
        <Revenue />
      ) : section === "audit" ? (
        <Audit />
      ) : (
        <Settings />
      )}
    </>
  );
}

function Settings() {
  const resource = useResource(() => api(`${root}/settings`), []);
  return (
    <StateView resource={resource}>
      {(data) => (
        <SettingsForm
          initial={data.settings}
          evidenceConfigured={data.evidenceConfigured}
          reload={resource.reload}
        />
      )}
    </StateView>
  );
}
function SettingsForm({ initial, evidenceConfigured, reload }) {
  const [form, setForm] = useState({
      issuer: initial?.issuer ?? { company: "", color: "#07354a" },
      instructions: initial?.instructions ?? {
        orangeMoney: "",
        bank: "",
        cash: "",
      },
      reason: "",
    }),
    action = useAction();
  const change = (group, key, value) =>
    setForm((f) => ({ ...f, [group]: { ...f[group], [key]: value } }));
  return (
    <form
      className="px-card lx-card"
      onSubmit={(e) => {
        e.preventDefault();
        action.run(async () => {
          await put(`${root}/settings`, form);
          reload();
        }, lt("saved"));
      }}
    >
      <h2>{lt("settings")}</h2>
      {!evidenceConfigured && (
        <p role="alert" className="lx-notice">
          {lt("noEvidenceKey")}
        </p>
      )}
      <div className="px-grid-2">
        {["company", "address", "phone", "email", "nif", "rccm"].map(
          (key) => (
            <Input
              key={key}
              name={key === "company" ? "issuer" : key}
              value={form.issuer[key]}
              onChange={(v) => change("issuer", key, v)}
              required={key === "company"}
              maxLength={key === "company" ? 120 : 1000}
            />
          ),
        )}
        <Field label={lt("color")} required>
          {(p) => (
            <ColorInput
              {...p}
              required
              value={form.issuer.color}
              onChange={(v) => change("issuer", "color", v)}
            />
          )}
        </Field>
      </div>
      <Text
        name="terms"
        value={form.issuer.terms}
        required={false}
        onChange={(v) => change("issuer", "terms", v)}
      />
      {["orangeMoney", "bank", "cash"].map((key) => (
        <Text
          key={key}
          name={key}
          value={form.instructions[key]}
          onChange={(v) => change("instructions", key, v)}
          required={false}
        />
      ))}
      <Text
        name="reason"
        value={form.reason}
        onChange={(v) => setForm((f) => ({ ...f, reason: v }))}
      />
      {action.messages}
      <button className="px-btn px-btn-primary" disabled={action.busy}>
        {lt("save")}
      </button>
    </form>
  );
}

function Companies({ session, preview }) {
  const resource = useResource(() => api(`${root}/companies`), []),
    catalog = useResource(
      () =>
        has(session, "platform.organizations.create")
          ? api(`${root}/plan-catalog`)
          : Promise.resolve([]),
      [session.permissions],
    );
  const [selected, setSelected] = useState("");
  return (
    <>
      <StateView resource={resource}>
        {(rows) => (
          <>
            <div className="lx-tabs">
              <Button onClick={resource.reload}>{lt("refresh")}</Button>
            </div>
            <div className="lx-table-wrap">
              <table className="lx-table">
                <thead>
                  <tr>
                    {["name", "plan", "status", "expiry"].map((k) => (
                      <th key={k}>{lt(k)}</th>
                    ))}
                    <th>{t("common.actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((c) => (
                    <tr key={c.id}>
                      <td>
                        {c.name}
                        <small>{c.slug}</small>
                      </td>
                      <td>{c.subscriptions[0]?.plan.name ?? "—"}</td>
                      <td>
                        {statusText(c.subscriptions[0]?.status ?? c.status)}
                      </td>
                      <td>{c.subscriptions[0]?.endsAt?.slice(0, 10) ?? "—"}</td>
                      <td>
                        <Button onClick={() => setSelected(c.id)}>
                          {lt("preview")}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!rows.length && <p>{lt("empty")}</p>}
            {selected && (
              <CompanyActions
                key={selected}
                company={rows.find((c) => c.id === selected)}
                session={session}
                catalog={catalog}
                reload={resource.reload}
                preview={preview}
              />
            )}
          </>
        )}
      </StateView>
      {has(session, "platform.organizations.create") && (
        <StateView resource={catalog}>
          {(plans) => <CompanyForm plans={plans} reload={resource.reload} />}
        </StateView>
      )}
    </>
  );
}
function CompanyForm({ plans, reload }) {
  const [form, setForm] = useState({
      requestId: crypto.randomUUID(),
      name: "",
      slug: "",
      administratorEmail: "",
      planId: "",
      periodMonths: 1,
      industry: "general",
      language: "fr",
      timezone: "Africa/Conakry",
    }),
    action = useAction();
  const change = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  return (
    <form
      className="px-card lx-card"
      onSubmit={(e) => {
        e.preventDefault();
        action.run(async () => {
          await post(`${root}/companies`, form);
          setForm((f) => ({
            ...f,
            requestId: crypto.randomUUID(),
            name: "",
            slug: "",
            administratorEmail: "",
          }));
          reload();
        }, lt("invitationSent"));
      }}
    >
      <h2>{lt("createCompany")}</h2>
      <label>
        <input
          type="checkbox"
          checked={form.draft ?? false}
          onChange={(e) => change("draft", e.target.checked)}
        />
        {gt("DRAFT")}
      </label>
      <div className="px-grid-2">
        <Input
          name="name"
          value={form.name}
          onChange={(v) => change("name", v)}
          maxLength={120}
        />
        <Input
          name="slug"
          value={form.slug}
          onChange={(v) => change("slug", v)}
          pattern="[a-z0-9]+(-[a-z0-9]+)*"
          maxLength={80}
        />
        <Input
          name="administratorEmail"
          type="email"
          value={form.administratorEmail}
          onChange={(v) => change("administratorEmail", v)}
        />
        <Select
          name="plan"
          value={form.planId}
          onChange={(v) => change("planId", v)}
          options={plans.map((p) => ({
            value: p.id,
            label: `${p.name} · ${p.currency}`,
          }))}
        />
        <Input
          type="number"
          min={1}
          max={120}
          name="period"
          value={String(form.periodMonths)}
          onChange={(v) => change("periodMonths", Number(v))}
        />
        <Select
          name="industry"
          value={form.industry}
          onChange={(v) => change("industry", v)}
          options={[
            "retail",
            "wholesale",
            "construction",
            "logistics",
            "real_estate",
            "education",
            "electronics",
            "printing",
            "digital_agency",
            "general",
          ].map((v) => ({ value: v, label: v.replaceAll("_", " ") }))}
        />
        <Select
          name="language"
          value={form.language}
          onChange={(v) => change("language", v)}
          options={[
            { value: "fr", label: "Français" },
            { value: "en", label: "English" },
          ]}
        />
        <Input
          name="timezone"
          value={form.timezone}
          onChange={(v) => change("timezone", v)}
        />
      </div>
      {action.messages}
      <button
        className="px-btn px-btn-primary"
        disabled={action.busy || !plans.length}
      >
        {lt("createCompany")}
      </button>
    </form>
  );
}
function CompanyActions({ company, session, catalog, reload, preview }) {
  const action = useAction(),
    [email, setEmail] = useState(""),
    [reason, setReason] = useState(""),
    [quote, setQuote] = useState({
      requestId: crypto.randomUUID(),
      planId: company?.subscriptions[0]?.plan.id ?? "",
      periodMonths: 1,
      graceDays: 0,
      discountAmount: "0",
    }),
    [trialDays, setTrialDays] = useState("14");
  if (!company) return null;
  const current = company.subscriptions[0];
  return (
    <section className="px-card lx-card">
      <h2>{company.name}</h2>
      {action.messages}
      {has(session, "platform.organizations.create") && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            action.run(
              () =>
                post(`${root}/companies/${company.id}/invitations`, { email }),
              lt("invitationSent"),
            );
          }}
        >
          <Input
            name="invitationEmail"
            type="email"
            value={email}
            onChange={setEmail}
          />
          <button className="px-btn px-btn-secondary" disabled={action.busy}>
            {lt("invitation")}
          </button>
        </form>
      )}
      <Text name="reason" value={reason} onChange={setReason} />
      {has(session, "platform.billing.view") &&
        has(session, "platform.subscriptions.manage") && (
          <AgreementInvoices
            companyId={company.id}
            reason={reason}
            onSaved={reload}
          />
        )}
      {has(session, "platform.modules.manage") && (
        <div className="lx-features">
          {company.enabledModules
            .filter(
              (m) => !["core", "platform", "portal"].includes(m.module.key),
            )
            .map((m) => (
              <Check
                key={m.module.key}
                name={m.module.name}
                checked={m.enabled}
                disabled={action.busy || reason.trim().length < 5}
                onChange={(enabled) =>
                  action.run(async () => {
                    await put(
                      `${root}/companies/${company.id}/modules/${m.module.key}`,
                      { enabled, reason },
                    );
                    reload();
                  }, lt("saved"))
                }
              />
            ))}
        </div>
      )}
      {has(session, "platform.subscriptions.manage") && (
        <>
          <h3>{lt("renewal")}</h3>
          <StateView resource={catalog}>
            {(plans) => (
              <form
                className="lx-card"
                onSubmit={(e) => {
                  e.preventDefault();
                  action.run(async () => {
                    const result = await post(`${root}/invoices`, {
                      ...Object.fromEntries(
                        Object.entries(quote).filter(
                          ([, v]) => v !== "" && v !== undefined,
                        ),
                      ),
                      organizationId: company.id,
                      reason,
                    });
                    setQuote((q) => ({ ...q, requestId: crypto.randomUUID() }));
                    reload();
                    if (has(session, "platform.billing.view"))
                      await preview(`${root}/invoices/${result.id}/document`);
                  }, lt("saved"));
                }}
              >
                <div className="px-grid-2">
                  <Select
                    name="plan"
                    value={quote.planId}
                    onChange={(v) =>
                      setQuote((q) => ({
                        requestId: crypto.randomUUID(),
                        planId: v,
                        periodMonths: q.periodMonths,
                        graceDays: q.graceDays,
                        discountAmount: "0",
                      }))
                    }
                    options={plans.map((p) => ({ value: p.id, label: p.name }))}
                  />
                  <Input
                    type="number"
                    min={1}
                    max={120}
                    name="period"
                    value={String(quote.periodMonths)}
                    onChange={(v) =>
                      setQuote((q) => ({ ...q, periodMonths: Number(v) }))
                    }
                  />
                  <Input
                    name="discountAmount"
                    value={quote.discountAmount}
                    onChange={(v) =>
                      setQuote((q) => ({ ...q, discountAmount: v }))
                    }
                    inputMode="decimal"
                  />
                  <Input
                    name="graceDays"
                    type="number"
                    min={0}
                    max={90}
                    value={quote.graceDays}
                    onChange={(v) =>
                      setQuote((q) => ({ ...q, graceDays: Number(v) }))
                    }
                  />
                </div>
                <AgreementFields
                  quote={quote}
                  setQuote={setQuote}
                  includedFeatures={
                    plans.find((p) => p.id === quote.planId)?.entitlements
                      ?.features ?? []
                  }
                />
                <button
                  className="px-btn px-btn-primary"
                  disabled={action.busy || reason.trim().length < 5}
                >
                  {lt("issueInvoice")}
                </button>
              </form>
            )}
          </StateView>
          {current && (
            <>
              <h3>{lt("lifecycle")}</h3>
              <p>{lt("trialHint")}</p>
              <Input
                name="trialDays"
                type="number"
                min={1}
                max={90}
                value={trialDays}
                onChange={setTrialDays}
              />
              <div className="lx-tabs">
                {[
                  ["SUSPEND", "suspend"],
                  ["RESUME", "resume"],
                  ["CANCEL", "cancel"],
                  ["TRIAL", "trial"],
                ].map(([key, label]) => (
                  <Button
                    key={key}
                    disabled={action.busy || reason.trim().length < 5}
                    onClick={() =>
                      action.run(async () => {
                        await post(
                          `${root}/subscriptions/${current.id}/lifecycle`,
                          {
                            requestId: crypto.randomUUID(),
                            action: key,
                            reason,
                            ...(key === "TRIAL"
                              ? { trialDays: Number(trialDays) }
                              : {}),
                          },
                        );
                        reload();
                      }, lt("saved"))
                    }
                  >
                    {lt(label)}
                  </Button>
                ))}
              </div>
              <ExpiryControls
                company={company}
                reason={reason}
                onSaved={reload}
              />
            </>
          )}
        </>
      )}
    </section>
  );
}

function Plans() {
  const resource = useResource(
    () => Promise.all([api("/platform/plans"), api("/platform/plan-presets")]),
    [],
  );
  return (
    <StateView resource={resource}>
      {([plans, presets]) => (
        <PlansForm plans={plans} presets={presets} reload={resource.reload} />
      )}
    </StateView>
  );
}
function PlansForm({ plans, presets, reload }) {
  const [form, setForm] = useState({
      key: "",
      name: "",
      currency: "GNF",
      sixMonthPrice: "",
      twentyFourMonthDiscount: "0",
      entitlements: presets.starter,
    }),
    action = useAction();
  const change = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  return (
    <>
      <Button
        disabled={action.busy}
        onClick={() =>
          action.run(async () => {
            await post(`${root}/commercial/initialize-plans`, {});
            reload();
          }, lt("saved"))
        }
      >
        {gt("initialize")}
      </Button>
      <div className="lx-records">
        {plans.map((p) => (
          <div className="lx-record" key={p.id}>
            <b>{p.name}</b>
            <span>{formatMoney(p.sixMonthPrice, p.currency)} / 6</span>
            <span>
              {formatMoney(p.monthlyPrice, p.currency)} {gt("perMonth")}
            </span>
            <Button
              onClick={() =>
                setForm({
                  key: p.key,
                  name: p.name,
                  currency: p.currency,
                  sixMonthPrice: String(p.sixMonthPrice),
                  twentyFourMonthDiscount: String(p.twentyFourMonthDiscount),
                  entitlements: p.entitlements ?? presets.essential,
                })
              }
            >
              {lt("preview")}
            </Button>
          </div>
        ))}
      </div>
      <form
        className="px-card lx-card"
        onSubmit={(e) => {
          e.preventDefault();
          action.run(async () => {
            await post("/platform/plans", {
              ...form,
              sixMonthPrice: form.monthlyPrice ? undefined : form.sixMonthPrice,
              monthlyPrice: form.monthlyPrice || undefined,
              twentyFourMonthDiscount: Number(form.twentyFourMonthDiscount),
            });
            reload();
          }, lt("saved"));
        }}
      >
        <h2>{lt("plans")}</h2>
        <div className="px-grid-2">
          <Input
            name="key"
            value={form.key}
            onChange={(v) => change("key", v)}
          />
          <Input
            name="planName"
            value={form.name}
            onChange={(v) => change("name", v)}
          />
          <Select
            name="currency"
            value={form.currency}
            onChange={(v) => change("currency", v)}
            options={["GNF", "USD", "EUR"].map((v) => ({ value: v, label: v }))}
          />
          <Input
            name="sixMonthPrice"
            required={!form.monthlyPrice}
            disabled={!!form.monthlyPrice}
            value={form.sixMonthPrice}
            onChange={(v) => change("sixMonthPrice", v)}
            inputMode="decimal"
          />
          <Field label={gt("monthlyPrice")}>
            {(p) => (
              <input
                {...p}
                inputMode="decimal"
                value={form.monthlyPrice ?? ""}
                onChange={(e) => change("monthlyPrice", e.target.value)}
              />
            )}
          </Field>
          <Input
            name="discount"
            value={form.twentyFourMonthDiscount}
            onChange={(v) => change("twentyFourMonthDiscount", v)}
            inputMode="decimal"
          />
          <Select
            name="preset"
            value=""
            required={false}
            onChange={(v) => v && change("entitlements", presets[v])}
            options={Object.keys(presets)
              .filter((k) => !["essential", "commerce"].includes(k))
              .map((v) => ({
                value: v,
                label: v[0].toUpperCase() + v.slice(1),
              }))}
          />
          <Input
            name="maxUsers"
            required={false}
            type="number"
            min={1}
            value={form.entitlements.maxUsers ?? ""}
            onChange={(v) =>
              change("entitlements", {
                ...form.entitlements,
                maxUsers: v ? Number(v) : null,
              })
            }
          />
          <Input
            name="maxBranches"
            required={false}
            type="number"
            min={1}
            value={form.entitlements.maxBranches ?? ""}
            onChange={(v) =>
              change("entitlements", {
                ...form.entitlements,
                maxBranches: v ? Number(v) : null,
              })
            }
          />
        </div>
        <div className="lx-features">
          {presets.enterprise.features.map((key) => (
            <Check
              key={key}
              name={`feature.${key}`}
              checked={form.entitlements.features.includes(key)}
              onChange={(enabled) =>
                change("entitlements", {
                  ...form.entitlements,
                  features: enabled
                    ? [...form.entitlements.features, key]
                    : form.entitlements.features.filter((f) => f !== key),
                })
              }
            />
          ))}
        </div>
        <PlanStudioFields
          value={form.entitlements.documentStudio}
          onChange={(documentStudio) =>
            change("entitlements", { ...form.entitlements, documentStudio })
          }
        />
        {action.messages}
        <button className="px-btn px-btn-primary" disabled={action.busy}>
          {lt("createPlan")}
        </button>
      </form>
    </>
  );
}

function Payments({ session, preview }) {
  const resource = useResource(() => api(`${root}/payments`), []),
    [selected, setSelected] = useState(null),
    [reason, setReason] = useState(""),
    [remittanceReference, setRemittance] = useState(""),
    action = useAction();
  return (
    <>
      <div className="lx-tabs">
        <Button onClick={resource.reload}>{lt("refresh")}</Button>
      </div>
      <p>{lt("independent")}</p>
      {action.messages}
      <StateView
        resource={resource}
        isEmpty={(rows) => !rows.length}
        empty={lt("empty")}
      >
        {(rows) => (
          <div className="lx-records">
            {rows.map((p) => (
              <section className="lx-record" key={p.id}>
                <b>
                  {p.company} · {formatMoney(p.amount, p.currency)}
                </b>
                <span>
                  {p.reference} · {p.method} · {statusText(p.status)}
                </span>
                <div className="lx-tabs">
                  {p.evidence.map((ev) => (
                    <Button
                      key={ev.id}
                      disabled={action.busy}
                      onClick={() =>
                        action.run(() =>
                          downloadEvidence(`${root}/evidence/${ev.id}`, ev.id),
                        )
                      }
                    >
                      {lt("download")} {ev.mimeType}
                    </Button>
                  ))}
                  {(p.receiptNumber || p.collectionReceiptNumber) && (
                    <Button
                      onClick={() =>
                        preview(`${root}/payments/${p.id}/receipt`)
                      }
                    >
                      {lt("receipt")}
                    </Button>
                  )}
                  {p.status === "PENDING" &&
                    has(session, "platform.billing.verify") && (
                      <Button onClick={() => setSelected(p)}>
                        {lt("payments")}
                      </Button>
                    )}
                </div>
                {selected?.id === p.id && (
                  <form
                    className="lx-card"
                    onSubmit={(e) => {
                      e.preventDefault();
                      action.run(async () => {
                        await post(`${root}/payments/${p.id}/decision`, {
                          action: "VERIFY",
                          reason,
                          ...(p.method === "CASH"
                            ? { remittanceReference }
                            : {}),
                        });
                        setSelected(null);
                        resource.reload();
                      }, lt("confirmed"));
                    }}
                  >
                    <Text name="reason" value={reason} onChange={setReason} />
                    {p.method === "CASH" && (
                      <Input
                        name="remittanceReference"
                        value={remittanceReference}
                        onChange={setRemittance}
                      />
                    )}
                    <button
                      className="px-btn px-btn-primary"
                      disabled={action.busy || reason.trim().length < 5}
                    >
                      {lt("verify")}
                    </button>
                    {p.method !== "CASH" && (
                      <Button
                        disabled={action.busy || reason.trim().length < 5}
                        onClick={() =>
                          action.run(async () => {
                            await post(`${root}/payments/${p.id}/decision`, {
                              action: "REJECT",
                              reason,
                            });
                            setSelected(null);
                            resource.reload();
                          }, lt("rejected"))
                        }
                      >
                        {lt("reject")}
                      </Button>
                    )}
                  </form>
                )}
              </section>
            ))}
          </div>
        )}
      </StateView>
    </>
  );
}
function Collections({ session, preview }) {
  const resource = useResource(() => api(`${root}/collections`), []),
    invoices = useResource(
      () =>
        has(session, "platform.collections.record")
          ? api(`${root}/collection-invoices`)
          : Promise.resolve([]),
      [session.permissions],
    ),
    action = useAction();
  const [form, setForm] = useState({
    requestId: crypto.randomUUID(),
    invoiceId: "",
    method: "CASH",
    reference: "",
    amount: "",
  });
  return (
    <>
      <p className="lx-notice">{lt("cashNotice")}</p>
      {action.messages}
      <StateView resource={invoices}>
        {(rows) =>
          has(session, "platform.collections.record") && (
            <form
              className="px-card lx-card"
              onSubmit={(e) => {
                e.preventDefault();
                action.run(async () => {
                  const { invoiceId, ...body } = form;
                  const payment = await post(
                    `${root}/collection-invoices/${invoiceId}/payments`,
                    body,
                  );
                  // A new collection needs its own request ID, or the API refuses it as a repeat.
                  setForm((f) => ({
                    ...f,
                    requestId: crypto.randomUUID(),
                    amount: "",
                    reference: "",
                  }));
                  resource.reload();
                  invoices.reload();
                  await preview(`${root}/collections/${payment.id}/receipt`);
                }, lt("received"));
              }}
            >
              <h2>{lt("collected")}</h2>
              <Select
                name="subscriptionInvoice"
                value={form.invoiceId}
                onChange={(v) => setForm((f) => ({ ...f, invoiceId: v }))}
                options={rows.map((i) => ({
                  value: i.id,
                  label: `${i.organization.name} · ${i.number} · ${formatMoney(i.amount, i.currency)}`,
                }))}
              />
              <Input
                name="amount"
                value={form.amount}
                onChange={(v) => setForm((f) => ({ ...f, amount: v }))}
                inputMode="decimal"
              />
              <Input
                name="reference"
                value={form.reference}
                onChange={(v) => setForm((f) => ({ ...f, reference: v }))}
              />
              <button className="px-btn px-btn-primary" disabled={action.busy}>
                {lt("collected")}
              </button>
            </form>
          )
        }
      </StateView>
      <StateView
        resource={resource}
        isEmpty={(rows) => !rows.length}
        empty={lt("empty")}
      >
        {(rows) => (
          <div className="lx-records">
            {rows.map((p) => (
              <div className="lx-record" key={p.id}>
                <b>
                  {p.reference} · {formatMoney(p.amount, p.currency)}
                </b>
                <span>{statusText(p.status)}</span>
                <Button
                  onClick={() => preview(`${root}/collections/${p.id}/receipt`)}
                >
                  {lt("collectionReceipt")}
                </Button>
              </div>
            ))}
          </div>
        )}
      </StateView>
    </>
  );
}
function Agents() {
  const resource = useResource(() => api(`${root}/agents`), []),
    [userId, setUser] = useState(""),
    [active, setActive] = useState(true),
    action = useAction();
  return (
    <StateView resource={resource}>
      {(data) => (
        <>
          <form
            className="px-card lx-card"
            onSubmit={(e) => {
              e.preventDefault();
              action.run(async () => {
                await put(`${root}/agents`, { userId, active });
                resource.reload();
              }, lt("saved"));
            }}
          >
            <h2>{lt("agents")}</h2>
            <p>{lt("agentHint")}</p>
            <Select
              name="user"
              value={userId}
              onChange={setUser}
              options={data.members.map((m) => ({
                value: m.id,
                label: `${m.firstName} ${m.lastName} · ${m.email}`,
              }))}
            />
            <Check name="active" checked={active} onChange={setActive} />
            {action.messages}
            <button className="px-btn px-btn-primary" disabled={action.busy}>
              {lt("registerAgent")}
            </button>
          </form>
          <div className="lx-records">
            {data.agents.map((a) => (
              <div className="lx-record" key={a.userId}>
                <b>
                  {data.members.find((m) => m.id === a.userId)?.email ??
                    a.userId}
                </b>
                <span>
                  {lt("active")}: {String(a.active)}
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </StateView>
  );
}

function Features({ session }) {
  const companies = useResource(() => api(`${root}/companies`), []),
    [companyId, setCompany] = useState(""),
    action = useAction();
  const resource = useResource(
    () =>
      companyId
        ? api(`${root}/companies/${companyId}/features`)
        : Promise.resolve(null),
    [companyId],
  );
  const releases = useResource(
    () =>
      has(session, "platform.feature_flags.manage")
        ? api(`${root}/features`)
        : Promise.resolve(null),
    [session.permissions],
  );
  const [form, setForm] = useState({
      requestId: crypto.randomUUID(),
      feature: "inventory",
      enabled: true,
      reason: "",
      startsAt: new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16),
      expiresAt: new Date(Date.now() + 30 * 86400000)
        .toISOString()
        .slice(0, 16),
    }),
    [configuration, setConfiguration] = useState({
      dailyCredits: 0,
      monthlyCredits: 0,
      employeeLimit: 0,
      model: "",
      monthlyBudget: "0",
      currency: "GNF",
    });
  const change = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  return (
    <>
      <StateView resource={companies}>
        {(rows) => (
          <Select
            name="company"
            value={companyId}
            onChange={setCompany}
            options={rows.map((c) => ({ value: c.id, label: c.name }))}
          />
        )}
      </StateView>
      {action.messages}
      <StateView resource={resource}>
        {(data) =>
          data && (
            <>
              <p>
                {lt("effective")}:{" "}
                {data.effective?.features
                  .map((k) => lt(`feature.${k}`))
                  .join(", ") ?? "—"}
              </p>
              <form
                className="px-card lx-card"
                onSubmit={(e) => {
                  e.preventDefault();
                  action.run(async () => {
                    await post(`${root}/companies/${companyId}/features`, {
                      ...form,
                      startsAt: new Date(form.startsAt).toISOString(),
                      expiresAt: new Date(form.expiresAt).toISOString(),
                      ...(form.feature.startsWith("ai_")
                        ? { configuration }
                        : {}),
                    });
                    setForm((f) => ({ ...f, requestId: crypto.randomUUID() }));
                    resource.reload();
                  }, lt("saved"));
                }}
              >
                <h2>{lt("features")}</h2>
                <Select
                  name="feature"
                  value={form.feature}
                  onChange={(v) => change("feature", v)}
                  options={Object.keys(data.readiness).map((k) => ({
                    value: k,
                    label: lt(`feature.${k}`),
                  }))}
                />
                <Check
                  name="enabled"
                  checked={form.enabled}
                  onChange={(v) => change("enabled", v)}
                />
                <div className="px-grid-2">
                  <Input
                    name="startsAt"
                    type="datetime-local"
                    value={form.startsAt}
                    onChange={(v) => change("startsAt", v)}
                  />
                  <Input
                    name="expiresAt"
                    type="datetime-local"
                    value={form.expiresAt}
                    onChange={(v) => change("expiresAt", v)}
                  />
                </div>
                <Text
                  name="reason"
                  value={form.reason}
                  onChange={(v) => change("reason", v)}
                />
                {form.feature.startsWith("ai_") && (
                  <>
                    <p className="lx-notice">{lt("future")}</p>
                    <div className="px-grid-2">
                      {[
                        "dailyCredits",
                        "monthlyCredits",
                        "employeeLimit",
                        "model",
                        "monthlyBudget",
                      ].map((key) => (
                        <Input
                          key={key}
                          name={key}
                          value={configuration[key]}
                          required={key !== "model"}
                          type={
                            [
                              "dailyCredits",
                              "monthlyCredits",
                              "employeeLimit",
                            ].includes(key)
                              ? "number"
                              : "text"
                          }
                          min={0}
                          onChange={(v) =>
                            setConfiguration((c) => ({
                              ...c,
                              [key]: [
                                "dailyCredits",
                                "monthlyCredits",
                                "employeeLimit",
                              ].includes(key)
                                ? Number(v)
                                : v,
                            }))
                          }
                        />
                      ))}
                    </div>
                  </>
                )}
                <button
                  className="px-btn px-btn-primary"
                  disabled={action.busy}
                >
                  {lt("grant")}
                </button>
              </form>
              <h3>{lt("overrideHistory")}</h3>
              <div className="lx-records">
                {data.overrides.map((o) => (
                  <div className="lx-record" key={o.id}>
                    <b>
                      {lt(`feature.${o.feature}`)} · {String(o.enabled)}
                    </b>
                    <span>
                      {o.startsAt} → {o.expiresAt}
                    </span>
                    <span>{o.reason}</span>
                    {!o.revokedAt && (
                      <Button
                        disabled={action.busy || form.reason.trim().length < 5}
                        onClick={() =>
                          action.run(async () => {
                            await post(`${root}/overrides/${o.id}/revoke`, {
                              enabled: false,
                              reason: form.reason,
                            });
                            resource.reload();
                          }, lt("saved"))
                        }
                      >
                        {lt("revoke")}
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </>
          )
        }
      </StateView>
      <StateView resource={releases}>
        {(data) =>
          data && (
            <section className="px-card lx-card">
              <h2>{lt("global")}</h2>
              <Text
                name="reason"
                value={form.reason}
                onChange={(v) => change("reason", v)}
              />
              {Object.entries(data.readiness).map(([key, ready]) => {
                const enabled =
                  data.releases.find((r) => r.key === key)?.enabled ??
                  ready.defaultEnabled;
                return (
                  <div className="lx-record" key={key}>
                    <b>{lt(`feature.${key}`)}</b>
                    {!ready.implemented || !ready.tested ? (
                      <span>{lt("globalUnavailable")}</span>
                    ) : (
                      <Button
                        disabled={action.busy || form.reason.trim().length < 5}
                        onClick={() =>
                          action.run(async () => {
                            await put(`${root}/features/${key}`, {
                              enabled: !enabled,
                              reason: form.reason,
                            });
                            releases.reload();
                            resource.reload();
                          }, lt("saved"))
                        }
                      >
                        {lt(enabled ? "globalOff" : "globalOn")}
                      </Button>
                    )}
                  </div>
                );
              })}
            </section>
          )
        }
      </StateView>
    </>
  );
}
function Revenue() {
  const resource = useResource(() => api(`${root}/revenue`), []);
  return (
    <StateView resource={resource}>
      {(data) => (
        <>
          {[
            ["confirmedRevenue", data.verified],
            ["awaitingRemittance", data.cashAwaitingRemittance],
            ["invoiced", data.invoiced],
          ].map(([key, rows]) => (
            <section className="px-card lx-card" key={key}>
              <h2>{lt(key)}</h2>
              {!rows.length && <p>{lt("empty")}</p>}
              {rows.map((r, i) => (
                <div className="lx-record" key={i}>
                  <b>{formatMoney(r._sum.amount ?? "0", r.currency)}</b>
                  <span>
                    {r.method ?? r.status ?? r.collectorId} · {r._count}
                  </span>
                </div>
              ))}
            </section>
          ))}
        </>
      )}
    </StateView>
  );
}
function Audit() {
  const resource = useResource(() => api(`${root}/audit`), []);
  return (
    <StateView resource={resource}>
      {(rows) => (
        <section className="px-card lx-card">
          <h2>{lt("audit")}</h2>
          {rows.map((r) => (
            <div className="lx-record" key={r.id}>
              <b>{r.action}</b>
              <span>
                {r.createdAt} · {r.resource}
              </span>
              <span>{r.userId}</span>
            </div>
          ))}
        </section>
      )}
    </StateView>
  );
}
