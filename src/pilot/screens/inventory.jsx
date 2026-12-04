import React, { useState } from "react";
import { api } from "../api.js";
import { lt } from "../launch-i18n.js";
import { PageHeader, StateView, useResource } from "../ui.jsx";
import { BranchField, defaultBranch } from "./common.jsx";
import { Button, Input, Select, has, post, useAction } from "./launch-ui.jsx";
import "./launch.css";

export default function Inventory({ session }) {
  const resource = useResource(() => api("/inventory/items"), []),
    action = useAction();
  const [form, setForm] = useState({
    code: "",
    name: "",
    category: "general",
    unit: "piece",
    currency: session.organization.defaultCurrency ?? "GNF",
    branchId: defaultBranch(session),
    cost: "0",
    minimumStock: "0",
  });
  const [receipt, setReceipt] = useState({
      itemId: "",
      quantity: "",
      idempotencyKey: crypto.randomUUID(),
    }),
    [movements, setMovements] = useState(null);
  const change = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  return (
    <>
      <PageHeader title={lt("inventory")} />
      {action.messages}
      <Button onClick={resource.reload}>{lt("refresh")}</Button>
      <StateView resource={resource}>
        {(rows) => (
          <>
            <div className="lx-table-wrap">
              <table className="lx-table">
                <thead>
                  <tr>
                    {[
                      "code",
                      "productName",
                      "quantity",
                      "unit",
                      "currency",
                    ].map((k) => (
                      <th key={k}>{lt(k)}</th>
                    ))}
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p) => (
                    <tr key={p.id}>
                      <td>{p.code}</td>
                      <td>{p.name}</td>
                      <td>{p.quantity}</td>
                      <td>{p.unit}</td>
                      <td>{p.currency}</td>
                      <td>
                        <Button
                          onClick={() =>
                            action.run(async () =>
                              setMovements(
                                await api(`/inventory/items/${p.id}/movements`),
                              ),
                            )
                          }
                        >
                          {lt("stockMovement")}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!rows.length && <p>{lt("empty")}</p>}
            {movements && (
              <section className="px-card lx-card">
                <h2>{lt("stockMovement")}</h2>
                {movements.map((m) => (
                  <div className="lx-record" key={m.id}>
                    <b>
                      {m.type} · {m.quantity}
                    </b>
                    <span>
                      {m.createdAt} · {m.balanceAfter}
                    </span>
                    <span>{m.notes}</span>
                  </div>
                ))}
              </section>
            )}
            {has(session, "inventory.receive") && (
              <>
                <form
                  className="px-card lx-card"
                  onSubmit={(e) => {
                    e.preventDefault();
                    action.run(async () => {
                      await post("/inventory/items", {
                        ...form,
                        branchId: form.branchId || undefined,
                      });
                      setForm((f) => ({ ...f, code: "", name: "" }));
                      resource.reload();
                    }, lt("saved"));
                  }}
                >
                  <h2>{lt("createItem")}</h2>
                  <div className="px-grid-2">
                    {[
                      "code",
                      "name",
                      "category",
                      "unit",
                      "cost",
                      "minimumStock",
                    ].map((key) => (
                      <Input
                        key={key}
                        name={key === "name" ? "productName" : key}
                        value={form[key]}
                        inputMode={
                          ["cost", "minimumStock"].includes(key)
                            ? "decimal"
                            : "text"
                        }
                        onChange={(v) => change(key, v)}
                      />
                    ))}
                    <Select
                      name="currency"
                      value={form.currency}
                      onChange={(v) => change("currency", v)}
                      options={["GNF", "USD", "EUR"].map((v) => ({
                        value: v,
                        label: v,
                      }))}
                    />
                    <BranchField
                      session={session}
                      value={form.branchId}
                      onChange={(v) => change("branchId", v)}
                    />
                  </div>
                  <button
                    className="px-btn px-btn-primary"
                    disabled={action.busy}
                  >
                    {lt("createItem")}
                  </button>
                </form>
                <form
                  className="px-card lx-card"
                  onSubmit={(e) => {
                    e.preventDefault();
                    action.run(async () => {
                      await post(
                        `/inventory/items/${receipt.itemId}/movements`,
                        {
                          type: "PURCHASE_RECEIPT",
                          quantity: receipt.quantity,
                          idempotencyKey: receipt.idempotencyKey,
                        },
                      );
                      setReceipt((r) => ({
                        ...r,
                        quantity: "",
                        idempotencyKey: crypto.randomUUID(),
                      }));
                      resource.reload();
                    }, lt("saved"));
                  }}
                >
                  <h2>{lt("receiveStock")}</h2>
                  <Select
                    name="product"
                    value={receipt.itemId}
                    onChange={(v) => setReceipt((r) => ({ ...r, itemId: v }))}
                    options={rows.map((p) => ({
                      value: p.id,
                      label: `${p.code} — ${p.name}`,
                    }))}
                  />
                  <Input
                    name="quantity"
                    value={receipt.quantity}
                    onChange={(v) => setReceipt((r) => ({ ...r, quantity: v }))}
                    inputMode="decimal"
                  />
                  <button
                    className="px-btn px-btn-primary"
                    disabled={action.busy}
                  >
                    {lt("receiveStock")}
                  </button>
                </form>
              </>
            )}
          </>
        )}
      </StateView>
    </>
  );
}
