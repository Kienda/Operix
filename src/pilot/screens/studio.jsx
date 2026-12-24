import React, { useEffect, useState } from "react";
import { api } from "../api.js";
import { getLanguage, t as text } from "../i18n.js";
import { navigate } from "../router.js";
import { dt, options } from "../studio-i18n.js";
import {
  ConfirmDialog,
  DefinitionList,
  Dialog,
  FormError,
  Notice,
  PageHeader,
  StateView,
  useResource,
  useToast,
} from "../ui.jsx";
import { Button, has, post, put, useAction } from "./launch-ui.jsx";
import { LivePreview, TemplateEditor } from "./studio-editor.jsx";
import {
  assetUrl,
  Choices,
  day,
  downloadPdf,
  Entry,
  INDUSTRIES,
  KINDS,
  LANGUAGES,
  moment,
  money,
  NameDialog,
  Pages,
  Pick,
  preparePng,
  printPages,
  ROOT,
  setDefault,
  Toggle,
  uploadImage,
} from "./studio-ui.jsx";
import "./launch.css";

const canIssue = (session) => has(session, "documents.issue");
const canEditTemplates = (session) => has(session, "documents.templates.manage");
const TABS = [
  ["home", ""],
  ["issue", "issue", canIssue],
  ["issued", "issued"],
  ["library", "library"],
  ["templates", "templates", canEditTemplates],
  ["identity", "identity", (s) => has(s, "documents.brand.manage")],
  [
    "stamps",
    "stamps",
    (s) =>
      ["documents.assets.manage", "documents.stamps.apply", "documents.signatures.apply"].some(
        (p) => has(s, p),
      ),
  ],
  ["numbering", "numbering", (s) => has(s, "documents.numbering.manage")],
  ["history", "history"],
];
const kindOptions = (kinds = KINDS) => options("kind", kinds);

/** Every tab is also checked by the API; hiding one is only a convenience. */
export default function Studio({ session, route }) {
  const overview = useResource(() => api(`${ROOT}/overview`), [session.permissions]);
  const [, section = "", id] = route.segments;
  const tabs = TABS.filter(([, , allowed]) => !allowed || allowed(session));
  const tab = tabs.find(([, path]) => path === section) ?? tabs[0];
  return (
    <>
      <PageHeader title={dt("title")} description={dt("description")} />
      <nav className="ds-tabs" aria-label={dt("title")}>
        {tabs.map(([key, path]) => (
          <a
            key={key}
            href={`/documents${path && `/${path}`}`}
            aria-current={tab[0] === key ? "page" : undefined}
            onClick={(e) => {
              if (e.ctrlKey || e.metaKey || e.shiftKey) return;
              e.preventDefault();
              navigate(`/documents${path && `/${path}`}`);
            }}
          >
            {dt(`tab.${key}`)}
          </a>
        ))}
      </nav>
      <StateView resource={overview}>
        {(data) => {
          const props = { session, data, id, query: route.query, reload: overview.reload };
          return {
            home: <Home {...props} />,
            issue: <Issue {...props} />,
            issued: id ? <IssuedDocument {...props} /> : <IssuedList {...props} />,
            library: <Library {...props} />,
            templates: id ? <EditTemplate {...props} /> : <MyTemplates {...props} />,
            identity: <Identity {...props} />,
            stamps: <Stamps {...props} />,
            numbering: <Numbering {...props} />,
            history: <History />,
          }[tab[0]];
        }}
      </StateView>
    </>
  );
}

// -------------------------------------------------------------- dashboard
function DocumentsTable({ rows }) {
  return (
    <div className="px-table-wrap">
      <table className="px-table">
        <thead>
          <tr>
            <th scope="col">{dt("number")}</th>
            <th scope="col">{dt("documentType")}</th>
            <th scope="col">{dt("customer")}</th>
            <th scope="col" className="px-num">
              {dt("amount")}
            </th>
            <th scope="col">{dt("date")}</th>
            <th scope="col">{dt("status")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td data-label={dt("number")}>
                <a href={`/documents/issued/${row.id}`}>
                  {row.number}
                  {row.revision > 1 && ` (R${row.revision})`}
                </a>
              </td>
              <td data-label={dt("documentType")}>{dt(`kind.${row.kind}`)}</td>
              <td data-label={dt("customer")}>{row.customerName}</td>
              <td data-label={dt("amount")} className="px-num">
                {money(row.total, row.currency)}
              </td>
              <td data-label={dt("date")}>{day(row.createdAt)}</td>
              <td data-label={dt("status")}>
                <span className={`px-badge px-badge-${row.status === "VOID" ? "red" : "green"}`}>
                  {dt(`status.${row.status}`)}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Home({ session, data }) {
  const { brand, counts, policy, recent } = data;
  const steps = [
    ["step1", "identity", brand.saved, has(session, "documents.brand.manage")],
    ["step2", "library", counts.templates > 0, true],
    ["step3", "issue", counts.documents > 0, canIssue(session)],
  ].filter((s) => s[3]);
  const limit = (value) => (value === null ? dt("unlimited") : value);
  const yes = (value) => dt(value ? "included" : "notIncluded");
  return (
    <div className="ds-stack">
      {(!brand.saved || !counts.documents) && (
        <section className="px-card ds-panel">
          <h2>{dt("startTitle")}</h2>
          <ol className="ds-steps">
            {steps.map(([key, path, done]) => (
              <li key={key} className={done ? "ds-done" : ""}>
                <a href={`/documents/${path}`}>
                  <b>{dt(key)}</b>
                  <small>{dt(`${key}Hint`)}</small>
                  {done && <span className="ds-flag">✓ {dt("done")}</span>}
                </a>
              </li>
            ))}
          </ol>
        </section>
      )}
      <dl className="ds-figures">
        {[
          ["countDocuments", counts.documents],
          ["countVoided", counts.voided],
          ["countTemplates", counts.templates],
          ["countApprovals", counts.approvals],
        ].map(([key, value]) => (
          <div key={key}>
            <dt>{dt(key)}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <section className="px-card ds-panel">
        <h2>{dt("recent")}</h2>
        {recent.length ? <DocumentsTable rows={recent} /> : <p>{dt("noDocuments")}</p>}
      </section>
      <section className="px-card ds-panel">
        <h2>{dt("planTitle")}</h2>
        <dl className="ds-figures ds-small">
          {[
            ["planTemplates", limit(policy.maxTemplates)],
            ["planStamps", limit(policy.maxStamps)],
            ["planSignatures", limit(policy.maxSignatures)],
            ["planAdvanced", yes(policy.advancedLayout)],
            ["planBranding", yes(policy.establishmentBranding)],
            ["planApprovals", yes(policy.approvals)],
          ].map(([key, value]) => (
            <div key={key}>
              <dt>{dt(key)}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}

// -------------------------------------------------------------- templates
const templateName = (t) => (typeof t.name === "string" ? t.name : t.name[getLanguage()]);

function Thumbnail({ template, language, onOpen }) {
  const layout = template.layout ?? template.draft;
  const drawing = useResource(
    () => post(`${ROOT}/preview`, { kind: template.kind, layout, language }),
    [template.key ?? template.id, template.revision, language],
  );
  return (
    <button
      type="button"
      className="ds-thumb"
      onClick={onOpen}
      aria-label={`${dt("preview")} : ${templateName(template)}`}
    >
      {drawing.data && <Pages document={drawing.data} label={templateName(template)} />}
    </button>
  );
}
function PreviewDialog({ template, language, onClose }) {
  const [blank, setBlank] = useState(false);
  return (
    <Dialog title={templateName(template)} description={dt("sample")} onClose={onClose} wide>
      <Toggle label={dt("showBlank")} checked={blank} onChange={setBlank} />
      <LivePreview
        kind={template.kind}
        layout={template.layout ?? template.draft}
        language={language}
        blank={blank}
      />
    </Dialog>
  );
}
function Library({ session, data }) {
  const toast = useToast();
  const templates = useResource(() => api(`${ROOT}/templates`), []);
  const [kind, setKind] = useState(""),
    [industry, setIndustry] = useState(""),
    [creating, setCreating] = useState(null),
    [shown, setShown] = useState(null);
  const action = useAction();
  const manage = canEditTemplates(session);
  return (
    <div className="ds-stack">
      <div className="ds-row">
        <Pick
          label={dt("documentType")}
          value={kind}
          onChange={setKind}
          options={[{ value: "", label: dt("allKinds") }, ...kindOptions()]}
        />
        <Pick
          label={dt("industry")}
          value={industry}
          onChange={setIndustry}
          options={[
            { value: "", label: dt("allIndustries") },
            ...options("industry", INDUSTRIES),
          ]}
        />
      </div>
      <p className="px-muted">{dt("blankHint")}</p>
      {action.messages}
      <StateView resource={templates}>
        {({ standard, defaults }) => (
          <div className="ds-gallery">
            {standard
              .filter(
                (t) =>
                  (!kind || t.kind === kind) &&
                  (!industry ||
                    t.industries.includes(industry) ||
                    t.industries.includes("general")),
              )
              .map((t) => (
                <article className="ds-card" key={t.key}>
                  <Thumbnail
                    template={t}
                    language={data.brand.language}
                    onOpen={() => setShown(t)}
                  />
                  <div>
                    <h3>{templateName(t)}</h3>
                    <p>
                      {dt(`kind.${t.kind}`)} · {dt(`format.${t.layout.page.format}`)}
                    </p>
                    {t.locked && <p>{dt("notInPlan")}</p>}
                    {defaults[t.kind] === t.key && (
                      <span className="px-badge px-badge-green">{dt("isDefault")}</span>
                    )}
                  </div>
                  <div className="ds-row">
                    {manage && (
                      <button
                        type="button"
                        className="px-btn px-btn-primary"
                        disabled={t.locked}
                        onClick={() => setCreating(t)}
                      >
                        {dt("customize")}
                      </button>
                    )}
                    {manage && !t.locked && defaults[t.kind] !== t.key && (
                      <Button
                        disabled={action.busy}
                        onClick={() =>
                          action.run(async () => {
                            await setDefault(t.kind, t.key);
                            toast(dt("saved"));
                            templates.reload();
                          })
                        }
                      >
                        {dt("useAsDefault")}
                      </Button>
                    )}
                    {has(session, "documents.download") && !t.locked && (
                      <Button
                        disabled={action.busy}
                        onClick={() =>
                          action.run(() =>
                            downloadPdf(
                              `${ROOT}/stationery?kind=${t.kind}&templateKey=${encodeURIComponent(t.key)}`,
                              templateName(t),
                            ),
                          )
                        }
                      >
                        {dt("blankPdf")}
                      </Button>
                    )}
                  </div>
                </article>
              ))}
          </div>
        )}
      </StateView>
      {shown && (
        <PreviewDialog
          template={shown}
          language={data.brand.language}
          onClose={() => setShown(null)}
        />
      )}
      {creating && (
        <NameDialog
          title={dt("createTemplate")}
          description={dt("createFrom", { name: templateName(creating) })}
          initial={templateName(creating)}
          confirm={dt("createTemplate")}
          onClose={() => setCreating(null)}
          onConfirm={async (name) => {
            const row = await post(`${ROOT}/templates`, { sourceKey: creating.key, name });
            navigate(`/documents/templates/${row.id}`);
          }}
        />
      )}
    </div>
  );
}
function MyTemplates({ session, data }) {
  const toast = useToast();
  const templates = useResource(() => api(`${ROOT}/templates`), []);
  const [copying, setCopying] = useState(null),
    [archiving, setArchiving] = useState(null);
  const action = useAction();
  return (
    <div className="ds-stack">
      {action.messages}
      <StateView
        resource={templates}
        isEmpty={(d) => !d.company.length}
        empty={
          <>
            <span>{dt("noTemplates")}</span>
            <a className="px-btn px-btn-primary" href="/documents/library">
              {dt("goLibrary")}
            </a>
          </>
        }
      >
        {({ company, defaults }) => (
          <div className="ds-gallery">
            {company.map((t) => (
              <article className="ds-card" key={t.id}>
                <Thumbnail
                  template={t}
                  language={data.brand.language}
                  onOpen={() => navigate(`/documents/templates/${t.id}`)}
                />
                <div>
                  <h3>{t.name}</h3>
                  <p>
                    {dt(`kind.${t.kind}`)} ·{" "}
                    {t.currentVersion ? dt("version", { n: t.currentVersion }) : dt("draft")}
                  </p>
                  {!t.withinPlan && <p>{dt("beyondPlan")}</p>}
                  {defaults[t.kind] === t.id && (
                    <span className="px-badge px-badge-green">{dt("isDefault")}</span>
                  )}
                </div>
                <div className="ds-row">
                  <a className="px-btn px-btn-primary" href={`/documents/templates/${t.id}`}>
                    {dt("edit")}
                  </a>
                  {t.currentVersion > 0 && t.withinPlan && defaults[t.kind] !== t.id && (
                    <Button
                      disabled={action.busy}
                      onClick={() =>
                        action.run(async () => {
                          await setDefault(t.kind, t.id);
                          toast(dt("saved"));
                          templates.reload();
                        })
                      }
                    >
                      {dt("useAsDefault")}
                    </Button>
                  )}
                  {t.currentVersion > 0 &&
                    t.withinPlan &&
                    has(session, "documents.download") && (
                      <Button
                        disabled={action.busy}
                        onClick={() =>
                          action.run(() =>
                            downloadPdf(
                              `${ROOT}/stationery?kind=${t.kind}&templateKey=${t.id}`,
                              t.name,
                            ),
                          )
                        }
                      >
                        {dt("blankPdf")}
                      </Button>
                    )}
                  <Button onClick={() => setCopying(t)}>{dt("duplicate")}</Button>
                  <Button onClick={() => setArchiving(t)}>{dt("archive")}</Button>
                </div>
              </article>
            ))}
          </div>
        )}
      </StateView>
      {copying && (
        <NameDialog
          title={dt("duplicate")}
          initial={`${copying.name} (2)`}
          confirm={dt("createTemplate")}
          onClose={() => setCopying(null)}
          onConfirm={async (name) => {
            const row = await post(`${ROOT}/templates`, { sourceKey: copying.id, name });
            navigate(`/documents/templates/${row.id}`);
          }}
        />
      )}
      {archiving && (
        <ConfirmDialog
          danger
          title={`${dt("archive")} : ${archiving.name}`}
          body={dt("archiveConfirm")}
          confirmLabel={dt("archive")}
          onClose={() => setArchiving(null)}
          onConfirm={async () => {
            await api(`${ROOT}/templates/${archiving.id}`, { method: "DELETE" });
            templates.reload();
          }}
        />
      )}
    </div>
  );
}
function EditTemplate({ id, data }) {
  const templates = useResource(() => api(`${ROOT}/templates`), [id]);
  return (
    <StateView resource={templates}>
      {({ company }) => {
        const template = company.find((t) => t.id === id);
        return template ? (
          <>
            <p>
              <a href="/documents/templates">← {dt("tab.templates")}</a>
            </p>
            <TemplateEditor
              key={id}
              template={template}
              policy={data.policy}
              defaultLanguage={data.brand.language}
            />
          </>
        ) : (
          <div className="px-state">{dt("noTemplates")}</div>
        );
      }}
    </StateView>
  );
}

// --------------------------------------------------------------- identity
function LogoField({ label, value, onChange, type = "LOGO" }) {
  const [url, setUrl] = useState(""),
    action = useAction();
  useEffect(() => {
    let live = true;
    setUrl("");
    if (value)
      assetUrl(value)
        .then((u) => live && setUrl(u))
        .catch(() => {});
    return () => {
      live = false;
    };
  }, [value]);
  return (
    <div>
      <b>{label}</b>
      <div className="ds-logo">
        {url && <img src={url} alt={label} />}
        <label className="px-btn px-btn-secondary">
          {dt(value ? "replaceLogo" : "chooseLogo")}
          <input
            className="px-sr"
            type="file"
            accept="image/png,image/jpeg"
            disabled={action.busy}
            aria-label={label}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              action.run(async () => {
                const image = await preparePng(file);
                // A new logo is a new asset: nothing changes until the identity is saved.
                const asset = await post(`${ROOT}/assets`, { type, name: label });
                await uploadImage(asset.id, image);
                onChange(asset.id);
              });
            }}
          />
        </label>
        {value && <Button onClick={() => onChange(null)}>{dt("removeLogo")}</Button>}
      </div>
      <small className="px-muted">{dt("imageHint")}</small>
      {action.messages}
    </div>
  );
}
function Identity({ data, reload }) {
  const [branchId, setBranch] = useState(""),
    [own, setOwn] = useState(false);
  const brands = useResource(() => api(`${ROOT}/brand`), []);
  const perBranch = data.policy.establishmentBranding && data.branches.length > 0;
  return (
    <div className="ds-stack">
      <p className="px-muted">{dt("identityHint")}</p>
      {perBranch && (
        <Pick
          label={dt("identityFor")}
          value={branchId}
          onChange={(v) => {
            setBranch(v);
            setOwn(false);
          }}
          options={[
            { value: "", label: dt("company") },
            ...data.branches.map((b) => ({ value: b.id, label: b.name })),
          ]}
        />
      )}
      <StateView resource={brands}>
        {({ company, establishments }) => {
          const existing = establishments.find((e) => e.branchId === branchId);
          if (branchId && !existing && !own)
            return (
              <div className="px-card ds-panel">
                <p>{dt("ownIdentity")}</p>
                <div>
                  <Button onClick={() => setOwn(true)}>{dt("createIdentity")}</Button>
                </div>
              </div>
            );
          const current = branchId ? (existing ?? { brand: company.brand, version: 0 }) : company;
          return (
            <IdentityForm
              key={`${branchId}:${current.version}`}
              branchId={branchId}
              current={current}
              removable={!!existing}
              onSaved={() => {
                brands.reload();
                reload();
              }}
            />
          );
        }}
      </StateView>
    </div>
  );
}
function IdentityForm({ branchId, current, removable, onSaved }) {
  const toast = useToast();
  const [brand, setBrand] = useState(current.brand),
    [phones, setPhones] = useState(current.brand.phones.join("\n")),
    [kind, setKind] = useState("invoice"),
    [removing, setRemoving] = useState(false);
  const templates = useResource(() => api(`${ROOT}/templates`), []);
  const action = useAction();
  const set = (key) => (value) => setBrand((b) => ({ ...b, [key]: value }));
  const value = {
    ...brand,
    phones: phones
      .split("\n")
      .map((p) => p.trim())
      .filter(Boolean),
  };
  const entry = (key, props = {}) => (
    <Entry key={key} label={dt(key)} value={brand[key]} onChange={set(key)} {...props} />
  );
  const arabic = { dir: "rtl", lang: "ar" };
  return (
    <div className="ds-editor">
      <form
        className="ds-controls"
        onSubmit={(e) => {
          e.preventDefault();
          action.run(async () => {
            await put(`${ROOT}/brand`, {
              ...(branchId ? { branchId } : {}),
              version: current.version,
              data: value,
            });
            toast(dt("saved"));
            onSaved();
          });
        }}
      >
        <section className="px-card ds-panel">
          <h2>{dt("secLook")}</h2>
          <LogoField
            label={dt("primaryLogo")}
            value={brand.logoAssetId}
            onChange={set("logoAssetId")}
          />
          <LogoField
            label={dt("secondaryLogo")}
            value={brand.secondaryLogoAssetId}
            onChange={set("secondaryLogoAssetId")}
          />
          <fieldset className="ds-photos">
            <legend>{dt("photos")}</legend>
            {/* Saved pictures, then one free slot while fewer than three are chosen. */}
            {[...brand.photoAssetIds, ...(brand.photoAssetIds.length < 3 ? [null] : [])].map(
              (id, i) => (
                <LogoField
                  key={id ?? "new"}
                  type="PHOTO"
                  label={dt("photoN", { n: i + 1 })}
                  value={id}
                  onChange={(next) =>
                    set("photoAssetIds")(
                      next
                        ? id
                          ? brand.photoAssetIds.map((p) => (p === id ? next : p))
                          : [...brand.photoAssetIds, next]
                        : brand.photoAssetIds.filter((p) => p !== id),
                    )
                  }
                />
              ),
            )}
            <small className="px-muted">{dt("photosIdentityHint")}</small>
          </fieldset>
          <div className="ds-pair">
            {["primaryColor", "secondaryColor"].map((key) => (
              <label className="ds-color" key={key}>
                <input
                  type="color"
                  value={brand[key]}
                  onChange={(e) => set(key)(e.target.value)}
                />
                {dt(key)}
              </label>
            ))}
            <Pick
              label={dt("documentLanguage")}
              value={brand.language}
              onChange={set("language")}
              options={options("lang", LANGUAGES)}
            />
          </div>
        </section>
        <section className="px-card ds-panel">
          <h2>{dt("secNames")}</h2>
          {entry("commercialName", { maxLength: 160, required: true })}
          {entry("legalName", { maxLength: 160 })}
          {entry("nameAr", { maxLength: 160, ...arabic })}
          {entry("slogan", { maxLength: 160 })}
          {entry("sloganAr", { maxLength: 160, ...arabic })}
          {entry("headerNote", { maxLength: 200 })}
          {entry("address", { maxLength: 300, multiline: true })}
          {entry("addressAr", { maxLength: 300, multiline: true, ...arabic })}
          <Entry label={dt("phones")} value={phones} onChange={setPhones} multiline />
          {entry("email", { maxLength: 254, type: "email" })}
          {entry("website", { maxLength: 200 })}
        </section>
        <section className="px-card ds-panel">
          <h2>{dt("secLegal")}</h2>
          {entry("nif", { maxLength: 60 })}
          {entry("rccm", { maxLength: 80 })}
          {entry("bank", { maxLength: 600, multiline: true })}
          {entry("mobileMoney", { maxLength: 600, multiline: true })}
        </section>
        <section className="px-card ds-panel">
          <h2>{dt("secTexts")}</h2>
          {entry("footer", { maxLength: 300, multiline: true })}
          {entry("terms", { maxLength: 2000, multiline: true })}
          <Entry
            label={dt("watermarkText")}
            value={brand.watermark}
            onChange={set("watermark")}
            maxLength={40}
          />
        </section>
        {action.messages}
        <div className="ds-row">
          <button className="px-btn px-btn-primary" disabled={action.busy}>
            {dt("save")}
          </button>
          {removable && (
            <Button onClick={() => setRemoving(true)}>{dt("removeIdentity")}</Button>
          )}
        </div>
      </form>
      <section className="ds-editor-preview" aria-label={dt("preview")}>
        <Pick label={dt("documentType")} value={kind} onChange={setKind} options={kindOptions()} />
        <StateView resource={templates}>
          {({ standard, company, defaults }) => {
            const chosen = defaults[kind];
            const layout =
              company.find((t) => t.id === chosen)?.draft ??
              (
                standard.find((t) => t.key === chosen) ??
                standard.find((t) => t.kind === kind && !t.locked)
              )?.layout;
            return layout ? (
              <LivePreview kind={kind} layout={layout} brand={value} language={brand.language} />
            ) : null;
          }}
        </StateView>
        <small className="px-muted">{dt("sample")}</small>
      </section>
      {removing && (
        <ConfirmDialog
          title={dt("removeIdentity")}
          body={dt("removeIdentityConfirm")}
          confirmLabel={dt("removeIdentity")}
          onClose={() => setRemoving(false)}
          onConfirm={async () => {
            await api(`${ROOT}/brand/${branchId}`, { method: "DELETE" });
            onSaved();
          }}
        />
      )}
    </div>
  );
}

// -------------------------------------------------------- stamps, signatures
function AssetImage({ asset }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let live = true;
    if (asset.currentVersion)
      assetUrl(asset.id)
        .then((u) => live && setUrl(u))
        .catch(() => {});
    return () => {
      live = false;
    };
  }, [asset.id, asset.currentVersion]);
  return url ? <img src={url} alt={asset.name} /> : <span>{dt("imageMissing")}</span>;
}
function AssetForm({ asset, type, data, members, onDone, onClose }) {
  const [form, setForm] = useState({
    name: asset?.name ?? "",
    branchId: asset?.branchId ?? "",
    holderUserId: asset?.holderUserId ?? "",
    holderName: asset?.holderName ?? "",
    holderTitle: asset?.holderTitle ?? "",
    kinds: asset?.kinds ?? [],
    requiresApproval: asset?.requiresApproval ?? (type === "SIGNATURE" && data.policy.approvals),
  });
  const [file, setFile] = useState(null),
    [transparent, setTransparent] = useState(true),
    // Kept after a failed upload, so that a retry does not create a second item.
    [created, setCreated] = useState(asset ?? null);
  const action = useAction();
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));
  return (
    <Dialog
      title={asset ? asset.name : dt(type === "STAMP" ? "addStamp" : "addSignature")}
      onClose={onClose}
    >
      <form
        className="px-form"
        onSubmit={(e) => {
          e.preventDefault();
          action.run(async () => {
            const body = {
              ...form,
              branchId: form.branchId || null,
              holderUserId: form.holderUserId || null,
            };
            let row = created;
            if (row) await put(`${ROOT}/assets/${row.id}`, body);
            else {
              row = await post(`${ROOT}/assets`, { type, ...body });
              setCreated(row);
            }
            if (file) await uploadImage(row.id, await preparePng(file, { transparent }));
            onDone();
          });
        }}
      >
        <Entry
          label={dt("assetName")}
          value={form.name}
          onChange={set("name")}
          maxLength={120}
          required
          data-autofocus
        />
        {type === "SIGNATURE" && (
          <>
            <Pick
              label={dt("holder")}
              value={form.holderUserId}
              onChange={(id) =>
                setForm((f) => ({
                  ...f,
                  holderUserId: id,
                  holderName: f.holderName || members.find((m) => m.userId === id)?.name || "",
                }))
              }
              options={[
                { value: "", label: "—" },
                ...members.map((m) => ({ value: m.userId, label: m.name })),
              ]}
            />
            <Entry
              label={dt("holderName")}
              value={form.holderName}
              onChange={set("holderName")}
              maxLength={120}
            />
            <Entry
              label={dt("holderTitle")}
              value={form.holderTitle}
              onChange={set("holderTitle")}
              maxLength={120}
            />
          </>
        )}
        {data.branches.length > 0 && (
          <Pick
            label={dt("branch")}
            value={form.branchId}
            onChange={set("branchId")}
            options={[
              { value: "", label: dt("allBranches") },
              ...data.branches.map((b) => ({ value: b.id, label: b.name })),
            ]}
          />
        )}
        <Choices
          legend={dt("allowedKinds")}
          values={form.kinds}
          onChange={set("kinds")}
          options={kindOptions()}
        />
        {data.policy.approvals && (
          <Toggle
            label={dt("requiresApproval")}
            checked={form.requiresApproval}
            onChange={set("requiresApproval")}
          />
        )}
        <div className="ds-panel">
          <label>
            {dt("image")}{" "}
            <input
              type="file"
              accept="image/png,image/jpeg"
              required={!created?.currentVersion}
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </label>
          <Toggle
            label={dt("transparentBackground")}
            checked={transparent}
            onChange={setTransparent}
          />
          <small className="px-muted">{dt("imageHint")}</small>
        </div>
        {action.messages}
        <button className="px-btn px-btn-primary" disabled={action.busy}>
          {dt("save")}
        </button>
      </form>
    </Dialog>
  );
}
function AssignDialog({ asset, members, onDone, onClose }) {
  const [ids, setIds] = useState(asset.userIds);
  const action = useAction();
  return (
    <Dialog
      title={`${dt("assign")} : ${asset.name}`}
      description={dt("assignHint")}
      onClose={onClose}
    >
      <form
        className="px-form"
        onSubmit={(e) => {
          e.preventDefault();
          action.run(async () => {
            await put(`${ROOT}/assets/${asset.id}/grants`, { userIds: ids });
            onDone();
          });
        }}
      >
        <div className="ds-scroll">
          <Choices
            legend={dt("assignedTo")}
            values={ids}
            onChange={setIds}
            options={members.map((m) => ({
              value: m.userId,
              label: m.role ? `${m.name} (${m.role})` : m.name,
            }))}
          />
        </div>
        {action.messages}
        <button className="px-btn px-btn-primary" disabled={action.busy}>
          {dt("save")}
        </button>
      </form>
    </Dialog>
  );
}
function Stamps({ session, data }) {
  const manager = has(session, "documents.assets.manage");
  const assets = useResource(
    () =>
      Promise.all([
        api(`${ROOT}/assets`),
        manager ? api(`${ROOT}/members`) : Promise.resolve([]),
      ]).then(([rows, members]) => ({ rows: rows.filter((r) => r.type !== "LOGO"), members })),
    [manager],
  );
  const uses = useResource(() => api(`${ROOT}/approvals`), []);
  const [dialog, setDialog] = useState(null);
  const action = useAction();
  const done = () => {
    setDialog(null);
    assets.reload();
    uses.reload();
  };
  const setStatus = (asset, status) =>
    action.run(async () => {
      await post(`${ROOT}/assets/${asset.id}/status`, { status });
      assets.reload();
    });
  return (
    <div className="ds-stack">
      <Notice>{dt("stampsHint")}</Notice>
      <p className="px-muted">{dt("notCertified")}</p>
      {action.messages}
      <StateView resource={assets}>
        {({ rows, members }) => (
          <section className="px-card ds-panel">
            {manager && (
              <div className="ds-row">
                <Button onClick={() => setDialog({ form: true, type: "STAMP" })}>
                  {dt("addStamp")}
                </Button>
                {data.policy.maxSignatures !== 0 && (
                  <Button onClick={() => setDialog({ form: true, type: "SIGNATURE" })}>
                    {dt("addSignature")}
                  </Button>
                )}
              </div>
            )}
            {!rows.length && <p>{dt("noAssets")}</p>}
            <div>
              {rows.map((asset) => (
                <article className="ds-asset" key={asset.id}>
                  <div>{manager && <AssetImage asset={asset} />}</div>
                  <div>
                    <h3>{asset.name}</h3>
                    <p>
                      {dt(asset.type)}{" "}
                      <span
                        className={`px-badge px-badge-${{ ACTIVE: "green", REVOKED: "red" }[asset.status] ?? "gray"}`}
                      >
                        {dt(`asset.${asset.status}`)}
                      </span>
                    </p>
                    <p className="px-muted">
                      {[
                        asset.holderName,
                        data.branches.find((b) => b.id === asset.branchId)?.name ??
                          dt("allBranches"),
                        asset.kinds.map((k) => dt(`kind.${k}`)).join(", "),
                        asset.requiresApproval && dt("requiresApproval"),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    {!asset.withinPlan && asset.status === "ACTIVE" && <p>{dt("beyondPlan")}</p>}
                    {manager && (
                      <p className="px-muted">
                        {dt("assignedTo")} :{" "}
                        {members
                          .filter((m) => asset.userIds.includes(m.userId))
                          .map((m) => m.name)
                          .join(", ") || "—"}
                      </p>
                    )}
                    {manager && asset.status !== "REVOKED" && (
                      <div className="ds-row">
                        <Button onClick={() => setDialog({ form: true, type: asset.type, asset })}>
                          {dt("edit")}
                        </Button>
                        <Button onClick={() => setDialog({ assign: asset })}>{dt("assign")}</Button>
                        <Button
                          disabled={action.busy}
                          onClick={() =>
                            setStatus(asset, asset.status === "ACTIVE" ? "INACTIVE" : "ACTIVE")
                          }
                        >
                          {dt(asset.status === "ACTIVE" ? "deactivate" : "activate")}
                        </Button>
                        <Button onClick={() => setDialog({ revoke: asset })}>{dt("revoke")}</Button>
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </div>
            {dialog?.form && (
              <AssetForm
                {...dialog}
                data={data}
                members={members}
                onDone={done}
                onClose={() => {
                  setDialog(null);
                  assets.reload();
                }}
              />
            )}
            {dialog?.assign && (
              <AssignDialog
                asset={dialog.assign}
                members={members}
                onDone={done}
                onClose={() => setDialog(null)}
              />
            )}
          </section>
        )}
      </StateView>
      {dialog?.revoke && (
        <ConfirmDialog
          danger
          title={`${dt("revoke")} : ${dialog.revoke.name}`}
          body={dt("revokeConfirm")}
          confirmLabel={dt("revoke")}
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            await post(`${ROOT}/assets/${dialog.revoke.id}/status`, { status: "REVOKED" });
            assets.reload();
            uses.reload();
          }}
        />
      )}
      <section className="px-card ds-panel">
        <h2>{dt("approvals")}</h2>
        <StateView resource={uses} isEmpty={(rows) => !rows.length} empty={dt("noApprovals")}>
          {(rows) => (
            <div className="lx-records">
              {rows.map((use) => (
                <div className="lx-record" key={use.id}>
                  <div>
                    <b>{use.asset.name}</b> · {dt(`kind.${use.kind}`)}{" "}
                    {use.document ? (
                      <a href={`/documents/issued/${use.documentId}`}>{use.document.number}</a>
                    ) : (
                      use.sourceNumber
                    )}{" "}
                    <span className="px-badge px-badge-gray">{dt(`use.${use.status}`)}</span>
                  </div>
                  <small className="px-muted">
                    {dt("requestedBy", { name: use.requestedByName })} · {day(use.requestedAt)}
                    {use.decidedByName && ` · ${dt("decidedBy", { name: use.decidedByName })}`}
                  </small>
                  {use.canDecide && (
                    <div className="ds-row">
                      {[
                        ["approve", true],
                        ["reject", false],
                      ].map(([key, approve]) => (
                        <Button
                          key={key}
                          disabled={action.busy}
                          onClick={() =>
                            action.run(async () => {
                              await post(`${ROOT}/approvals/${use.id}/decision`, { approve });
                              uses.reload();
                            })
                          }
                        >
                          {dt(key)}
                        </Button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </StateView>
      </section>
    </div>
  );
}

// ----------------------------------------------------------------- issuing
function Issue({ session, data, query }) {
  const kinds = KINDS.filter(
    (k) =>
      data.policy.kinds.includes(k) &&
      has(
        session,
        { invoice: "invoices.view", payment_receipt: "receipts.view" }[k] ?? "quotations.view",
      ),
  );
  const [kind, setKind] = useState(kinds.includes(query.kind) ? query.kind : (kinds[0] ?? "")),
    [search, setSearch] = useState(""),
    [term, setTerm] = useState("");
  const source = query.source;
  useEffect(() => {
    const timer = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);
  const sources = useResource(
    () =>
      kind && !source
        ? api(`${ROOT}/sources?kind=${kind}&search=${encodeURIComponent(term)}`)
        : Promise.resolve([]),
    [kind, term, source],
  );
  if (!kind) return <Notice>{dt("notInPlan")}</Notice>;
  if (source)
    return <Compose key={`${kind}${source}`} {...{ session, data, kind, sourceId: source }} />;
  return (
    <div className="ds-stack">
      <div className="ds-row">
        <Pick
          label={dt("documentType")}
          value={kind}
          onChange={setKind}
          options={kindOptions(kinds)}
        />
        <div className="ds-grow">
          <Entry
            label={dt("search")}
            type="search"
            placeholder={dt("searchHint")}
            value={search}
            onChange={setSearch}
          />
        </div>
      </div>
      <section className="px-card ds-panel">
        <h2>{dt("chooseSource")}</h2>
        <p className="px-muted">{dt(`source.${kind}`)}</p>
        <StateView resource={sources} isEmpty={(rows) => !rows.length} empty={dt("noSources")}>
          {(rows) => (
            <div className="px-table-wrap">
              <table className="px-table">
                <thead>
                  <tr>
                    <th scope="col">{dt("number")}</th>
                    <th scope="col">{dt("customer")}</th>
                    <th scope="col" className="px-num">
                      {dt("amount")}
                    </th>
                    <th scope="col">{dt("date")}</th>
                    <th scope="col">{text("common.actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <td data-label={dt("number")}>{row.number}</td>
                      <td data-label={dt("customer")}>{row.customer}</td>
                      <td data-label={dt("amount")} className="px-num">
                        {money(row.total, row.currency)}
                      </td>
                      <td data-label={dt("date")}>{day(row.date)}</td>
                      <td>
                        {row.document ? (
                          <a
                            className="px-btn px-btn-secondary"
                            href={`/documents/issued/${row.document.id}`}
                          >
                            {dt("openDocument")}
                          </a>
                        ) : (
                          <a
                            className="px-btn px-btn-primary"
                            href={`/documents/issue?kind=${kind}&source=${row.id}`}
                          >
                            {dt("select")}
                          </a>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </StateView>
      </section>
    </div>
  );
}
function Compose({ session, data, kind, sourceId }) {
  const toast = useToast();
  const setup = useResource(
    () =>
      Promise.all([api(`${ROOT}/templates`), api(`${ROOT}/assets`)]).then(([t, assets]) => ({
        templates: [
          ...t.company
            .filter((c) => c.kind === kind && c.currentVersion && c.withinPlan)
            .map((c) => ({ value: c.id, label: c.name })),
          ...t.standard
            .filter((s) => s.kind === kind && !s.locked)
            .map((s) => ({ value: s.key, label: templateName(s) })),
        ],
        assets: assets.filter(
          (a) =>
            a.status === "ACTIVE" &&
            a.withinPlan &&
            a.currentVersion > 0 &&
            (!a.userIds || a.userIds.includes(session.user.id)) &&
            (!a.kinds.length || a.kinds.includes(kind)),
        ),
      })),
    [kind],
  );
  const [templateKey, setTemplate] = useState(""),
    [language, setLanguage] = useState(""),
    [stampId, setStamp] = useState(""),
    [signatureId, setSignature] = useState(""),
    // One identifier per attempt: a retry after a network failure cannot issue twice.
    [requestId, setRequestId] = useState(() => crypto.randomUUID()),
    [approval, setApproval] = useState(false),
    [values, setValues] = useState({}),
    [shown, setShown] = useState({});
  // The preview follows the typed lines once typing pauses.
  useEffect(() => {
    const timer = setTimeout(() => setShown(values), 400);
    return () => clearTimeout(timer);
  }, [values]);
  const lines = (typed) =>
    Object.entries(typed)
      .filter(([, value]) => value.trim())
      .map(([label, value]) => ({ label, value }));
  const draft = (typed) => ({
    kind,
    sourceId,
    ...(templateKey ? { templateKey } : {}),
    ...(language ? { language } : {}),
    ...(lines(typed).length ? { fields: lines(typed) } : {}),
  });
  const preview = useResource(
    () => post(`${ROOT}/documents/preview`, draft(shown)),
    [templateKey, language, JSON.stringify(shown)],
  );
  // Kept while the next preview loads, so that typing never loses its place.
  const [last, setLast] = useState(null);
  useEffect(() => {
    if (preview.data) setLast(preview.data);
  }, [preview.data]);
  const fieldLabels = last?.fieldLabels ?? [];
  const action = useAction();
  const renew = (set) => (value) => {
    set(value);
    setRequestId(crypto.randomUUID());
    setApproval(false);
    action.clear();
  };
  const issue = () =>
    action.run(async () => {
      try {
        const document = await post(`${ROOT}/documents`, {
          ...draft(values),
          requestId,
          ...(stampId ? { stampId } : {}),
          ...(signatureId ? { signatureId } : {}),
        });
        toast(dt("issued"));
        navigate(`/documents/issued/${document.id}`);
      } catch (e) {
        if (e.code === "ASSET_APPROVAL_REQUIRED") setApproval(true);
        throw e;
      }
    });
  return (
    <div className="ds-stack">
      <p>
        <a href={`/documents/issue?kind=${kind}`}>← {dt("changeSource")}</a>
      </p>
      <div className="ds-editor">
        <section className="px-card ds-panel">
          <h2>{dt(`kind.${kind}`)}</h2>
          <StateView resource={setup}>
            {({ templates, assets }) => {
              const pick = (type) =>
                assets
                  .filter((a) => a.type === type)
                  .map((a) => ({ value: a.id, label: a.name }));
              const needsApproval = assets.filter(
                (a) => a.requiresApproval && [stampId, signatureId].includes(a.id),
              );
              return (
                <>
                  <Pick
                    label={dt("template")}
                    value={templateKey || preview.data?.templateKey}
                    onChange={(v) => {
                      // Another template asks for other lines.
                      setValues({});
                      setShown({});
                      renew(setTemplate)(v);
                    }}
                    options={templates}
                  />
                  <Pick
                    label={dt("language")}
                    value={language || preview.data?.language || data.brand.language}
                    onChange={renew(setLanguage)}
                    options={options("lang", LANGUAGES)}
                  />
                  {fieldLabels.length > 0 && (
                    <fieldset className="ds-photos">
                      <legend>{dt("documentLines")}</legend>
                      {fieldLabels.map((label) => (
                        <Entry
                          key={label}
                          label={label}
                          maxLength={200}
                          value={values[label] ?? ""}
                          onChange={(v) => {
                            renew(setValues)({ ...values, [label]: v });
                          }}
                        />
                      ))}
                    </fieldset>
                  )}
                  {has(session, "documents.stamps.apply") && pick("STAMP").length > 0 && (
                    <Pick
                      label={dt("STAMP")}
                      value={stampId}
                      onChange={renew(setStamp)}
                      options={[{ value: "", label: dt("noStamp") }, ...pick("STAMP")]}
                    />
                  )}
                  {has(session, "documents.signatures.apply") && pick("SIGNATURE").length > 0 && (
                    <Pick
                      label={dt("SIGNATURE")}
                      value={signatureId}
                      onChange={renew(setSignature)}
                      options={[{ value: "", label: dt("noSignature") }, ...pick("SIGNATURE")]}
                    />
                  )}
                  <p className="px-muted">{dt("issueHint")}</p>
                  {action.messages}
                  {approval ? (
                    <Button
                      disabled={action.busy}
                      onClick={() =>
                        action.run(async () => {
                          for (const asset of needsApproval)
                            await post(`${ROOT}/approvals`, { assetId: asset.id, kind, sourceId });
                          setApproval(false);
                        }, dt("approvalAsked"))
                      }
                    >
                      {dt("askApproval")}
                    </Button>
                  ) : (
                    <button
                      type="button"
                      className="px-btn px-btn-primary"
                      // What is issued is what the preview shows.
                      disabled={
                        action.busy || !preview.data || JSON.stringify(values) !== JSON.stringify(shown)
                      }
                      onClick={issue}
                    >
                      {dt("issue")}
                    </button>
                  )}
                </>
              );
            }}
          </StateView>
        </section>
        <section className="ds-editor-preview" aria-label={dt("preview")}>
          <small className="px-muted">{dt("specimenHint")}</small>
          {last && !preview.error ? (
            <Pages document={preview.data ?? last} label={dt(`kind.${kind}`)} />
          ) : (
            <StateView resource={preview}>
              {(drawn) => <Pages document={drawn} label={dt(`kind.${kind}`)} />}
            </StateView>
          )}
        </section>
      </div>
    </div>
  );
}

// -------------------------------------------------------- issued documents
function IssuedList() {
  const [filter, setFilter] = useState({ page: 1 }),
    [search, setSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(
      () => setFilter((f) => ((f.search ?? "") === search ? f : { ...f, search, page: 1 })),
      300,
    );
    return () => clearTimeout(timer);
  }, [search]);
  const set = (key) => (value) => setFilter((f) => ({ ...f, [key]: value, page: 1 }));
  const params = new URLSearchParams(Object.entries(filter).filter(([, v]) => v));
  const documents = useResource(() => api(`${ROOT}/documents?${params}`), [String(params)]);
  return (
    <div className="ds-stack">
      <div className="ds-row">
        <div className="ds-grow">
          <Entry
            label={dt("search")}
            type="search"
            placeholder={dt("searchHint")}
            value={search}
            onChange={setSearch}
          />
        </div>
        <Pick
          label={dt("documentType")}
          value={filter.kind}
          onChange={set("kind")}
          options={[{ value: "", label: dt("allKinds") }, ...kindOptions()]}
        />
        <Pick
          label={dt("status")}
          value={filter.status}
          onChange={set("status")}
          options={[
            { value: "", label: dt("allStatuses") },
            ...options("status", ["ISSUED", "VOID"]),
          ]}
        />
        <Entry label={dt("from")} type="date" value={filter.from} onChange={set("from")} />
        <Entry label={dt("to")} type="date" value={filter.to} onChange={set("to")} />
      </div>
      <section className="px-card ds-panel">
        <StateView
          resource={documents}
          isEmpty={(d) => !d.rows.length}
          empty={dt("noDocuments")}
        >
          {({ rows, pages, total }) => (
            <>
              <DocumentsTable rows={rows} />
              {pages > 1 && (
                <div className="ds-row">
                  <Button
                    disabled={filter.page <= 1}
                    onClick={() => setFilter((f) => ({ ...f, page: f.page - 1 }))}
                  >
                    {dt("previous")}
                  </Button>
                  <span>{dt("pageOf", { page: filter.page, pages, total })}</span>
                  <Button
                    disabled={filter.page >= pages}
                    onClick={() => setFilter((f) => ({ ...f, page: f.page + 1 }))}
                  >
                    {dt("next")}
                  </Button>
                </div>
              )}
            </>
          )}
        </StateView>
      </section>
    </div>
  );
}
function ShareDialog({ document: d, session, onClose }) {
  const [hours, setHours] = useState("72"),
    [link, setLink] = useState("");
  const action = useAction();
  const shares = useResource(() => api("/commercial/shares"), [link]);
  const company = session.organization.name;
  const message = dt("shareMessage", { number: d.number, company, link });
  const phone = d.customerPhone.replace(/\D/g, "");
  return (
    <Dialog title={`${dt("share")} : ${d.number}`} description={dt("shareHint")} onClose={onClose}>
      <form
        className="px-form"
        onSubmit={(e) => {
          e.preventDefault();
          action.run(async () => {
            const share = await post("/commercial/shares", {
              kind: "issued_document",
              resourceId: d.id,
              visibility: "LINK",
              expiresHours: Number(hours),
            });
            setLink(share.shareUrl);
          });
        }}
      >
        <Pick
          label={dt("validity")}
          value={hours}
          onChange={setHours}
          options={options("hours", ["24", "72", "168"])}
        />
        <button className="px-btn px-btn-primary" disabled={action.busy}>
          {dt("createLink")}
        </button>
        {link && (
          <>
            <input className="ds-link" readOnly value={link} aria-label={dt("createLink")} />
            <div className="ds-row">
              <Button
                onClick={() =>
                  action.run(() => navigator.clipboard.writeText(link), dt("copied"))
                }
              >
                {dt("copyLink")}
              </Button>
              <a
                className="px-btn px-btn-secondary"
                target="_blank"
                rel="noopener noreferrer"
                href={`https://wa.me/${phone}?text=${encodeURIComponent(message)}`}
              >
                {dt("sendWhatsApp")}
              </a>
              <a
                className="px-btn px-btn-secondary"
                href={`mailto:${encodeURIComponent(d.customerEmail)}?subject=${encodeURIComponent(`${company} · ${d.number}`)}&body=${encodeURIComponent(message)}`}
              >
                {dt("sendEmail")}
              </a>
            </div>
          </>
        )}
        {action.messages}
      </form>
      <StateView resource={shares}>
        {(rows) => {
          const open = rows.filter(
            (r) => r.resourceId === d.id && !r.revokedAt && new Date(r.expiresAt) > new Date(),
          );
          return open.length ? (
            <div className="ds-panel">
              <h3>{dt("activeLinks")}</h3>
              {open.map((r) => (
                <div className="ds-row" key={r.id}>
                  <span className="ds-grow">
                    {dt("expires", { date: moment(r.expiresAt) })}
                  </span>
                  <Button
                    disabled={action.busy}
                    onClick={() =>
                      action.run(async () => {
                        await post(`/commercial/shares/${r.id}/revoke`, {});
                        setLink("");
                        shares.reload();
                      }, dt("linkRevoked"))
                    }
                  >
                    {dt("revokeLink")}
                  </Button>
                </div>
              ))}
            </div>
          ) : null;
        }}
      </StateView>
    </Dialog>
  );
}
function IssuedDocument({ id, session }) {
  const toast = useToast();
  const document = useResource(() => api(`${ROOT}/documents/${id}`), [id]);
  const [dialog, setDialog] = useState("");
  const action = useAction();
  return (
    <StateView resource={document}>
      {(d) => (
        <div className="ds-stack">
          <p>
            <a href="/documents/issued">← {dt("tab.issued")}</a>
          </p>
          <section className="px-card ds-panel">
            <h2>
              {dt(`kind.${d.kind}`)} {d.number}{" "}
              <span className={`px-badge px-badge-${d.status === "VOID" ? "red" : "green"}`}>
                {dt(`status.${d.status}`)}
              </span>
            </h2>
            {d.status === "VOID" && (
              <Notice tone="warning">
                {dt("voidedBy", { name: d.voidedByName, reason: d.voidReason })}
              </Notice>
            )}
            <DefinitionList
              items={[
                [dt("customer"), d.customerName],
                [dt("amount"), money(d.total, d.currency)],
                [dt("date"), moment(d.createdAt)],
                [dt("issuedBy"), d.createdByName],
                [
                  dt("templateUsed"),
                  `${d.templateName} · ${dt("version", { n: d.templateVersion })}`,
                ],
                [dt("revision"), d.revision > 1 ? d.revision : ""],
                [dt("STAMP"), d.assets.stamp?.name],
                [dt("SIGNATURE"), d.assets.signature?.name],
              ]}
            />
            <div className="ds-row">
              {has(session, "documents.download") && (
                <button
                  type="button"
                  className="px-btn px-btn-primary"
                  disabled={action.busy}
                  onClick={() =>
                    action.run(() => downloadPdf(`${ROOT}/documents/${id}/pdf`, d.number))
                  }
                >
                  {dt("download")}
                </button>
              )}
              <Button onClick={() => action.run(() => printPages(d))}>{dt("print")}</Button>
              {has(session, "documents.share") && d.status === "ISSUED" && (
                <Button onClick={() => setDialog("share")}>{dt("share")}</Button>
              )}
              {has(session, "documents.void") && d.status === "ISSUED" && (
                <button
                  type="button"
                  className="px-btn px-btn-ghost-danger"
                  onClick={() => setDialog("void")}
                >
                  {dt("void")}
                </button>
              )}
              {d.status === "VOID" && canIssue(session) && (
                <a
                  className="px-btn px-btn-secondary"
                  href={`/documents/issue?kind=${d.kind}&source=${d.sourceId}`}
                >
                  {dt("issue")}
                </a>
              )}
            </div>
            {action.messages}
          </section>
          <div className="ds-main-pages">
            <Pages document={d} label={`${dt(`kind.${d.kind}`)} ${d.number}`} />
          </div>
          {dialog === "share" && (
            <ShareDialog document={d} session={session} onClose={() => setDialog("")} />
          )}
          {dialog === "void" && (
            <ConfirmDialog
              danger
              title={`${dt("void")} : ${d.number}`}
              body={dt("voidConfirm")}
              reason={{ label: dt("reason"), required: true }}
              confirmLabel={dt("void")}
              onClose={() => setDialog("")}
              onConfirm={async (reason) => {
                await post(`${ROOT}/documents/${id}/void`, { reason });
                toast(dt("voided"));
                document.reload();
              }}
            />
          )}
        </div>
      )}
    </StateView>
  );
}

// --------------------------------------------------------------- numbering
function NumberRow({ kind, branch, scheme, year, onSaved }) {
  const toast = useToast();
  const [prefix, setPrefix] = useState(scheme?.prefix ?? ""),
    [startAt, setStart] = useState("");
  const action = useAction();
  return (
    <form
      className="lx-record"
      onSubmit={(e) => {
        e.preventDefault();
        action.run(async () => {
          await put(`${ROOT}/numbering`, {
            kind,
            ...(branch ? { branchId: branch.id } : {}),
            prefix,
            ...(startAt ? { startAt: Number(startAt) } : {}),
          });
          toast(dt("saved"));
          onSaved();
        });
      }}
    >
      <b>
        {dt(`kind.${kind}`)}
        {branch && ` · ${branch.name}`}
      </b>
      <span className="px-muted">
        {scheme ? `${dt("nextNumber")} : ${scheme.next}` : dt("currentNumbering")}
      </span>
      <div className="ds-row">
        <Entry
          label={dt("prefix")}
          value={prefix}
          onChange={(v) => setPrefix(v.toUpperCase())}
          maxLength={17}
          pattern="[A-Z0-9]{1,8}(-[A-Z0-9]{1,8})?"
          required
        />
        <Entry
          label={dt("startAt")}
          type="number"
          min={1}
          max={900000}
          value={startAt}
          onChange={setStart}
        />
        <button className="px-btn px-btn-secondary" disabled={action.busy || !prefix}>
          {dt("save")}
        </button>
      </div>
      {prefix && !scheme && (
        <small className="px-muted">
          {prefix}-{year}-{String(startAt || 1).padStart(6, "0")}
        </small>
      )}
      {action.messages}
    </form>
  );
}
function Numbering({ data }) {
  const numbering = useResource(() => api(`${ROOT}/numbering`), []);
  const [branchId, setBranch] = useState("");
  const branch = data.branches.find((b) => b.id === branchId);
  return (
    <div className="ds-stack">
      <p className="px-muted">
        {dt("numberingHint")} {dt("numberingExample")} {dt("startAtHint")}
      </p>
      {data.branches.length > 0 && (
        <Pick
          label={dt("branch")}
          value={branchId}
          onChange={setBranch}
          options={[
            { value: "", label: dt("allBranches") },
            ...data.branches.map((b) => ({ value: b.id, label: b.name })),
          ]}
        />
      )}
      <StateView resource={numbering}>
        {({ schemes, year }) => (
          <div className="lx-records">
            {KINDS.map((kind) => {
              const scheme = schemes.find(
                (s) => s.kind === kind && (s.branchId ?? "") === branchId,
              );
              return (
                <NumberRow
                  key={`${kind}${branchId}${scheme?.next}`}
                  {...{ kind, branch, scheme, year }}
                  onSaved={numbering.reload}
                />
              );
            })}
          </div>
        )}
      </StateView>
    </div>
  );
}

// ----------------------------------------------------------------- history
function History() {
  const history = useResource(() => api(`${ROOT}/history`), []);
  return (
    <section className="px-card ds-panel">
      <StateView resource={history} isEmpty={(rows) => !rows.length} empty={dt("noHistory")}>
        {(rows) => (
          <div className="lx-records">
            {rows.map((row) => (
              <div className="lx-record" key={row.id}>
                <b>
                  {dt(`action.${row.action}`)}
                  {row.metadata?.number && ` · ${row.metadata.number}`}
                </b>
                <small className="px-muted">
                  {moment(row.createdAt)} · {row.userName}
                </small>
              </div>
            ))}
          </div>
        )}
      </StateView>
    </section>
  );
}

/** Recipient view of a shared personalized document. */
export function SharedStudioDocument({ data, pdfPath, token }) {
  const action = useAction();
  return (
    <div className="ds-stack">
      {data.status === "VOID" && <FormError>{dt("voidNotice")}</FormError>}
      <div className="ds-row">
        <button
          type="button"
          className="px-btn px-btn-primary"
          disabled={action.busy}
          onClick={() =>
            action.run(() =>
              downloadPdf(pdfPath, data.document.number, { "x-document-share-token": token }),
            )
          }
        >
          {dt("download")}
        </button>
        <Button onClick={() => action.run(() => printPages(data))}>{dt("print")}</Button>
      </div>
      {action.messages}
      <div className="ds-main-pages">
        <Pages document={data} label={data.document.number} />
      </div>
    </div>
  );
}
