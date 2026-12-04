import React, { useState } from "react";
import { api } from "../api.js";
import { gt } from "../guinea-i18n.js";
import { StateView, useResource } from "../ui.jsx";
export default function AgreementInvoices({ companyId, reason, onSaved }) {
  const rows = useResource(
      () => api(`/platform/launch/commercial/companies/${companyId}/invoices`),
      [companyId],
    ),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <>
      <h3>{gt("agreement")}</h3>
      {error && <p role="alert">{error}</p>}
      <StateView resource={rows}>
        {(items) => (
          <div className="lx-records">
            {items.map((i) => (
              <div className="lx-record" key={i.id}>
                <b>{i.number}</b>
                <span>
                  {i.amount} {i.currency} · {i.status}
                </span>
                {i.status === "OPEN" && (
                  <button
                    className="px-btn px-btn-secondary"
                    disabled={busy || reason.trim().length < 5}
                    onClick={async () => {
                      setBusy(true);
                      setError("");
                      try {
                        await api(
                          `/platform/launch/commercial/companies/${companyId}/invoices/${i.id}/void`,
                          {
                            method: "POST",
                            body: { requestId: crypto.randomUUID(), reason },
                          },
                        );
                        rows.reload();
                        onSaved();
                      } catch (err) {
                        setError(err.message);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    {gt("voidOffer")}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </StateView>
    </>
  );
}
