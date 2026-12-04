import React, { useState } from "react";
import { api } from "../api.js";
import { gt } from "../guinea-i18n.js";
import { StateView, useResource, Field } from "../ui.jsx";
export default function ExpiryControls({ company, reason, onSaved }) {
  const history = useResource(
    () => api(`/platform/launch/commercial/companies/${company.id}/history`),
    [company.id],
  );
  const [date, setDate] = useState(
      company.subscriptions[0]?.endsAt?.slice(0, 10) ?? "",
    ),
    [grace, setGrace] = useState(
      company.subscriptions[0]?.graceEndsAt && company.subscriptions[0]?.endsAt
        ? Math.max(
            0,
            Math.round(
              (new Date(company.subscriptions[0].graceEndsAt) -
                new Date(company.subscriptions[0].endsAt)) /
                86400000,
            ),
          )
        : 0,
    ),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <>
      <h3>{gt("history")}</h3>
      <StateView resource={history}>
        {(rows) => (
          <ul>
            {rows.map((h) => (
              <li key={h.id}>
                {h.createdAt.slice(0, 10)} · {h.action} · {h.toStatus}
              </li>
            ))}
          </ul>
        )}
      </StateView>
      {["ACTIVE", "TRIAL", "EXPIRING_SOON", "EXPIRED"].includes(
        company.subscriptions[0]?.status,
      ) && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await api(
                `/platform/launch/commercial/companies/${company.id}/expiration`,
                {
                  method: "PUT",
                  body: {
                    requestId: crypto.randomUUID(),
                    endsAt: `${date}T23:59:59.000Z`,
                    graceDays: grace,
                    reason,
                  },
                },
              );
              history.reload();
              onSaved();
              setError("");
            } catch (err) {
              setError(err.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label={gt("adjustExpiry")} required>
            {(p) => (
              <input
                {...p}
                required
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            )}
          </Field>
          <Field label={gt("graceDays")} required>
            {(p) => (
              <input
                {...p}
                required
                type="number"
                min={0}
                max={90}
                value={grace}
                onChange={(e) => setGrace(Number(e.target.value))}
              />
            )}
          </Field>
          {error && <p role="alert">{error}</p>}
          <button
            className="px-btn px-btn-secondary"
            disabled={busy || reason.trim().length < 5}
          >
            {gt("adjustExpiry")}
          </button>
        </form>
      )}
    </>
  );
}
