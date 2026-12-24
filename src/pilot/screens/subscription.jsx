import React, { useState } from "react";
import { api } from "../api.js";
import { lt } from "../launch-i18n.js";
import { PageHeader, StateView, useResource, Field } from "../ui.jsx";
import { DocumentPreview } from "./document-preview.jsx";
import {
  Button,
  Input,
  Select,
  has,
  post,
  useAction,
  downloadEvidence,
  formatMoney,
  statusText,
} from "./launch-ui.jsx";
import "./launch.css";
import { DocumentActions } from "./document-tools.jsx";
import SubscriptionSummary from "./subscription-summary.jsx";
import { gt } from "../guinea-i18n.js";

// Same rule as the API: a method is usable once GHT has written instructions.
const paymentMethods = [
  { value: "ORANGE_MONEY", key: "orangeMoney" },
  { value: "BANK", key: "bank" },
];
const availableMethods = (instructions) =>
  paymentMethods.filter(
    ({ key }) => String(instructions?.[key] ?? "").trim().length >= 10,
  );

export default function Subscription({ session }) {
  const resource = useResource(() => api("/billing"), []),
    action = useAction(),
    submission = useAction(),
    proof = useAction();
  const [doc, setDoc] = useState(null),
    [payment, setPayment] = useState(null),
    [file, setFile] = useState(null),
    [proofPayment, setProofPayment] = useState(null);
  const [form, setForm] = useState({
    requestId: crypto.randomUUID(),
    invoiceId: "",
    method: "",
    amount: "",
    reference: "",
  });
  const change = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  // Never preselect a method GHT has not set up; pick the only one for the user.
  function method(data) {
    const available = availableMethods(data.instructions);
    if (available.some(({ value }) => value === form.method))
      return form.method;
    return available.length === 1 ? available[0].value : "";
  }
  function refresh() {
    for (const a of [action, submission, proof]) a.clear();
    resource.reload();
  }
  // Each payment card shows the result of its own buttons.
  function runProof(paymentId, task, success) {
    setProofPayment(paymentId);
    return proof.run(task, success);
  }
  async function preview(path, run = action.run) {
    await run(async () => {
      const match = path.match(/billing\/(invoices|payments)\/([^/]+)/);
      setDoc({
        ...(await api(path)),
        ...(match
          ? {
              shareKind:
                match[1] === "invoices"
                  ? "subscription_invoice"
                  : "subscription_receipt",
              shareResourceId: match[2],
            }
          : {}),
      });
    });
  }
  return (
    <>
      <PageHeader
        title={lt("billing")}
        description={lt("billingDescription")}
      />
      <StateView resource={resource}>
        {(data) => (
          <>
            <div className="lx-tabs">
              <Button onClick={refresh}>{lt("refresh")}</Button>
              {doc && (
                <>
                  <Button onClick={() => setDoc(null)}>{lt("close")}</Button>
                  <Button onClick={() => window.print()}>{lt("print")}</Button>
                </>
              )}
            </div>
            {action.messages}
            {doc ? (
              <>
                <DocumentPreview document={doc} />
                <DocumentActions document={doc} session={session} />
              </>
            ) : (
              <>
                <section className="px-card lx-card">
                  <h2>
                    {data.subscription?.agreement?.planName ??
                      data.subscription?.plan.name ??
                      lt("plan")}
                  </h2>
                  <p>
                    {lt("status")}:{" "}
                    {statusText(
                      data.lifecycle ?? data.subscription?.status ?? "—",
                    )}
                  </p>
                  <p>
                    {lt("expiry")}:{" "}
                    {data.subscription?.endsAt?.slice(0, 10) ?? "—"}
                  </p>
                  {data.upcomingExpiry && (
                    <p role="status" className="lx-notice">
                      {data.subscription?.endsAt &&
                      new Date(data.subscription.endsAt) <= new Date()
                        ? lt("expired")
                        : lt("upcoming")}
                    </p>
                  )}
                  {[
                    "EXPIRED",
                    "AWAITING_PAYMENT",
                    "PENDING_VERIFICATION",
                    "SUSPENDED",
                    "CANCELLED",
                  ].includes(data.subscription?.status) && (
                    <p role="status">{lt("readonly")}</p>
                  )}
                </section>
                <SubscriptionSummary data={data} session={session} />
                <section className="px-card lx-card">
                  <h2>{lt("instructions")}</h2>
                  <p>
                    {data.issuer.company} · {data.issuer.phone} ·{" "}
                    {data.issuer.email}
                  </p>
                  {["orangeMoney", "bank", "cash"].map((key) => (
                    <div key={key}>
                      <h3>{lt(key)}</h3>
                      <p className="lx-pre">
                        {data.instructions[key] || lt("noInstructions")}
                      </p>
                    </div>
                  ))}
                </section>
                <section className="px-card lx-card">
                  <h2>{lt("subscriptionInvoice")}</h2>
                  <p>{lt("latest")}</p>
                  <div className="lx-records">
                    {data.invoices.map((invoice) => (
                      <div className="lx-record" key={invoice.id}>
                        <b>{invoice.number}</b>
                        <span>
                          {formatMoney(invoice.amount, invoice.currency)} ·{" "}
                          {statusText(invoice.status)}
                        </span>
                        <Button
                          onClick={() =>
                            preview(`/billing/invoices/${invoice.id}/document`)
                          }
                        >
                          {lt("preview")}
                        </Button>
                      </div>
                    ))}
                  </div>
                </section>
                {has(session, "billing.submit") &&
                  data.invoices.some((i) => i.status === "OPEN") && (
                    <form
                      className="px-card lx-card"
                      onSubmit={(e) => {
                        e.preventDefault();
                        submission.run(async () => {
                          const { invoiceId, ...body } = {
                            ...form,
                            method: method(data),
                          };
                          const result = await post(
                            `/billing/invoices/${invoiceId}/payments`,
                            body,
                          );
                          setPayment(result);
                          setForm((f) => ({
                            ...f,
                            requestId: crypto.randomUUID(),
                            amount: "",
                            reference: "",
                          }));
                          resource.reload();
                        }, lt("pending"));
                      }}
                    >
                      <h2>{lt("submitPayment")}</h2>
                      <p>{lt("manual")}</p>
                      <div className="px-grid-2">
                        <Select
                          name="subscriptionInvoice"
                          value={form.invoiceId}
                          onChange={(v) => change("invoiceId", v)}
                          options={data.invoices
                            .filter((i) => i.status === "OPEN")
                            .map((i) => ({
                              value: i.id,
                              label: `${i.number} · ${formatMoney(i.amount, i.currency)}`,
                            }))}
                        />
                        <Select
                          name="method"
                          value={method(data)}
                          onChange={(v) => change("method", v)}
                          options={availableMethods(data.instructions).map(
                            ({ value, key }) => ({ value, label: lt(key) }),
                          )}
                        />
                        <Input
                          name="amount"
                          value={form.amount}
                          onChange={(v) => change("amount", v)}
                          inputMode="decimal"
                        />
                        <Input
                          name="reference"
                          value={form.reference}
                          onChange={(v) => change("reference", v)}
                          maxLength={120}
                        />
                      </div>
                      {submission.messages}
                      {!availableMethods(data.instructions).length && (
                        <p role="status" className="lx-notice">
                          {lt("noPaymentMethods")}
                        </p>
                      )}
                      <button
                        className="px-btn px-btn-primary"
                        disabled={
                          submission.busy ||
                          !availableMethods(data.instructions).length
                        }
                      >
                        {lt("submitPayment")}
                      </button>
                    </form>
                  )}
                {payment && (
                  <p role="status" className="lx-payment-status">
                    {statusText(
                      data.payments.find((p) => p.id === payment.id)?.status ??
                        payment.status,
                    )}{" "}
                    · {payment.reference}
                  </p>
                )}
                <section className="px-card lx-card">
                  <h2>{lt("payments")}</h2>
                  <p>{lt("manual")}</p>
                  {data.payments.length === 0 && <p>{lt("empty")}</p>}
                  {data.payments.map((p) => (
                    <div className="lx-record" key={p.id}>
                      <b>
                        {formatMoney(p.amount, p.currency)} · {p.reference}
                      </b>
                      <span>
                        {statusText(p.status)} ·{" "}
                        {lt(
                          {
                            BANK: "bank",
                            CASH: "cash",
                            ORANGE_MONEY: "orangeMoney",
                          }[p.method] ?? p.method,
                        )}
                      </span>
                      <time dateTime={p.createdAt}>
                        {gt("recordedAt")}: {p.createdAt.slice(0, 10)}
                      </time>
                      {p.verifiedAt && (
                        <time dateTime={p.verifiedAt}>
                          {gt("verifiedAt")}: {p.verifiedAt.slice(0, 10)}
                        </time>
                      )}
                      <div className="lx-tabs">
                        {p.evidence.map((ev) => (
                          <Button
                            key={ev.id}
                            disabled={proof.busy}
                            onClick={() =>
                              runProof(p.id, () =>
                                downloadEvidence(
                                  `/billing/evidence/${ev.id}`,
                                  ev.id,
                                ),
                              )
                            }
                          >
                            {lt("download")} {ev.mimeType}
                          </Button>
                        ))}
                        {(p.receiptNumber || p.collectionReceiptNumber) && (
                          <Button
                            onClick={() =>
                              preview(
                                `/billing/payments/${p.id}/receipt`,
                                (task) => runProof(p.id, task),
                              )
                            }
                          >
                            {lt("receipt")}
                          </Button>
                        )}
                      </div>
                      {proofPayment === p.id && proof.messages}
                      {p.status === "PENDING" &&
                        p.method !== "CASH" &&
                        has(session, "billing.submit") && (
                          <form
                            className="lx-upload"
                            onSubmit={(e) => {
                              e.preventDefault();
                              runProof(p.id, async () => {
                                if (!file || file.size > 512000)
                                  throw new Error(lt("evidence"));
                                await api(
                                  `/billing/payments/${p.id}/evidence`,
                                  {
                                    method: "POST",
                                    rawBody: file,
                                    contentType: file.type,
                                  },
                                );
                                setFile(null);
                                resource.reload();
                              }, lt("evidenceSaved"));
                            }}
                          >
                            <Field label={lt("evidence")} required>
                              {(props) => (
                                <input
                                  {...props}
                                  type="file"
                                  required
                                  accept="application/pdf,image/png,image/jpeg"
                                  onChange={(e) =>
                                    setFile(e.target.files?.[0] ?? null)
                                  }
                                />
                              )}
                            </Field>
                            <button
                              className="px-btn px-btn-secondary"
                              disabled={proof.busy}
                            >
                              {lt("upload")}
                            </button>
                          </form>
                        )}
                    </div>
                  ))}
                </section>
              </>
            )}
          </>
        )}
      </StateView>
    </>
  );
}
