import React, { useState } from "react";
import { api } from "../api.js";
import { lt } from "../launch-i18n.js";
import { StateView, useResource } from "../ui.jsx";
import { DocumentPreview } from "./commercial.jsx";
import { Button, Select, Input, has, post, useAction } from "./launch-ui.jsx";

// Loaded on demand: most screens never draw a personalized document.
const SharedStudioDocument = React.lazy(() =>
  import("./studio.jsx").then((m) => ({ default: m.SharedStudioDocument })),
);

export function exportDocument(document) {
  const safe = { ...document };
  delete safe.shareKind;
  delete safe.shareResourceId;
  const blob = new Blob([JSON.stringify(safe, null, 2)], {
      type: "application/json",
    }),
    url = URL.createObjectURL(blob),
    link = window.document.createElement("a");
  link.href = url;
  link.download = `${String(document.number ?? document.kind).replace(/[^a-zA-Z0-9_-]/g, "-")}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function DocumentActions({ document, session }) {
  const shares = useResource(
    () =>
      document.shareResourceId && has(session, "documents.view")
        ? api("/commercial/shares")
        : Promise.resolve([]),
    [document.shareResourceId],
  );
  const recipients = useResource(
    () =>
      has(session, "documents.share") && document.shareResourceId
        ? api("/commercial/share-recipients")
        : Promise.resolve([]),
    [document.shareResourceId, session.permissions],
  );
  const [recipientUserId, setRecipient] = useState(""),
    [visibility, setVisibility] = useState("RECIPIENT"),
    [expiresHours, setHours] = useState("24"),
    [share, setShare] = useState(null),
    action = useAction();
  return (
    <section className="lx-card">
      <Button onClick={() => exportDocument(document)}>
        {lt("exportDocument")}
      </Button>
      <StateView resource={shares}>
        {(rows) => (
          <div>
            {rows
              .filter(
                (r) =>
                  r.resourceId === document.shareResourceId &&
                  !r.revokedAt &&
                  new Date(r.expiresAt) > new Date(),
              )
              .map((r) => (
                <div className="lx-record" key={r.id}>
                  <span>
                    {lt(
                      r.visibility === "LINK"
                        ? "anyoneWithLink"
                        : "recipientOnly",
                    )}{" "}
                    · {new Date(r.expiresAt).toLocaleString()}
                  </span>
                  <Button
                    onClick={() =>
                      action.run(async () => {
                        await post(`/commercial/shares/${r.id}/revoke`);
                        shares.reload();
                        setShare(null);
                      }, lt("shareRevoked"))
                    }
                  >
                    {lt("revoke")}
                  </Button>
                </div>
              ))}
          </div>
        )}
      </StateView>
      {has(session, "documents.share") && document.shareResourceId && (
        <StateView resource={recipients}>
          {(rows) => (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                action.run(async () =>
                  setShare(
                    await post("/commercial/shares", {
                      kind: document.shareKind,
                      resourceId: document.shareResourceId,
                      visibility,
                      ...(visibility === "RECIPIENT"
                        ? { recipientUserId }
                        : {}),
                      expiresHours: Number(expiresHours),
                    }),
                  ),
                );
              }}
            >
              <Select
                name="shareAccess"
                value={visibility}
                onChange={setVisibility}
                options={[
                  { value: "RECIPIENT", label: lt("recipientOnly") },
                  ...(["invoice", "payment_receipt"].includes(
                    document.shareKind,
                  )
                    ? [{ value: "LINK", label: lt("anyoneWithLink") }]
                    : []),
                ]}
              />
              <p>
                {lt(
                  visibility === "LINK"
                    ? "publicShareNotice"
                    : "privateShareNotice",
                )}
              </p>
              {visibility === "RECIPIENT" && (
                <Select
                  name="shareRecipient"
                  value={recipientUserId}
                  onChange={setRecipient}
                  options={rows.map((r) => ({
                    value: r.userId,
                    label: r.name,
                  }))}
                />
              )}
              <Input
                name="shareHours"
                type="number"
                min={1}
                max={168}
                value={expiresHours}
                onChange={setHours}
              />
              <button
                className="px-btn px-btn-secondary"
                disabled={action.busy}
              >
                {lt("createPrivateShare")}
              </button>
            </form>
          )}
        </StateView>
      )}
      {action.messages}
      {share && (
        <div>
          <Input
            name="privateShareUrl"
            required={false}
            value={share.shareUrl}
            onChange={() => {}}
            readOnly
          />
          <p>{share.expiresAt}</p>
          <div className="lx-tabs">
            <Button
              onClick={() =>
                action.run(
                  () => navigator.clipboard.writeText(share.shareUrl),
                  lt("copied"),
                )
              }
            >
              {lt("copyLink")}
            </Button>
            <Button
              onClick={() =>
                action.run(async () => {
                  await post(`/commercial/shares/${share.id}/revoke`);
                  setShare(null);
                }, lt("shareRevoked"))
              }
            >
              {lt("revoke")}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
export default function SharedDocument({ token, external = false }) {
  const resource = useResource(
    () =>
      api(`/commercial/${external ? "shared-link" : "shared"}`, {
        headers: { "x-document-share-token": token ?? "" },
      }),
    [token, external],
  );
  return (
    <>
      <h1>{lt("sharedDocument")}</h1>
      <StateView resource={resource}>
        {(data) => data.pages ? (
          <SharedStudioDocument
            data={data}
            token={token ?? ""}
            pdfPath={`/commercial/${external ? "shared-link" : "shared"}/pdf`}
          />
        ) : (
          <>
            <div className="lx-tabs">
              <Button onClick={() => window.print()}>{lt("print")}</Button>
              <Button onClick={() => exportDocument(data.document)}>
                {lt("exportDocument")}
              </Button>
            </div>
            <p>{lt(external ? "publicShareNotice" : "privateShareNotice")}</p>
            <DocumentPreview document={data.document} />
          </>
        )}
      </StateView>
    </>
  );
}
