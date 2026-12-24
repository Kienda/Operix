import React, { useState } from "react";
import { api } from "../api.js";
import { getLanguage, t as text } from "../i18n.js";
import { dt, options } from "../studio-i18n.js";
import { Dialog, StateView, useResource, useToast } from "../ui.jsx";
import { Button, post, put, useAction } from "./launch-ui.jsx";
import { LivePreview, TemplateEditor } from "./studio-editor.jsx";
import { Choices, Entry, INDUSTRIES, KINDS, NameDialog, Pick, Toggle } from "./studio-ui.jsx";

const ADMIN = "/platform/document-studio";
const nameOf = (t) => (typeof t.name === "string" ? t.name : t.name[getLanguage()]);

function AvailabilityDialog({ template, plans, companies, onDone, onClose }) {
  const [form, setForm] = useState({
    active: template.active,
    planKeys: template.planKeys,
    organizationIds: template.organizationIds,
  });
  const action = useAction();
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));
  return (
    <Dialog title={`${dt("availability")} : ${nameOf(template)}`} onClose={onClose}>
      <form
        className="px-form"
        onSubmit={(e) => {
          e.preventDefault();
          action.run(async () => {
            const key = encodeURIComponent(template.key ?? template.id);
            await put(`${ADMIN}/templates/${key}/availability`, form);
            onDone();
          });
        }}
      >
        <Toggle label={dt("active")} checked={form.active} onChange={set("active")} />
        <Choices
          legend={dt("onlyPlans")}
          values={form.planKeys}
          onChange={set("planKeys")}
          options={plans.map((p) => ({ value: p.key, label: p.name }))}
        />
        {companies.length > 0 && (
          <div className="ds-scroll">
            <Choices
              legend={dt("onlyCompanies")}
              values={form.organizationIds}
              onChange={set("organizationIds")}
              options={companies.map((c) => ({ value: c.id, label: c.name }))}
            />
          </div>
        )}
        {action.messages}
        <button className="px-btn px-btn-primary" disabled={action.busy}>
          {dt("save")}
        </button>
      </form>
    </Dialog>
  );
}

/** GHT chooses what companies are offered; it never sees their identity or stamps here. */
export default function StudioAdmin() {
  const toast = useToast();
  const catalog = useResource(() => api(`${ADMIN}/templates`), []);
  const companies = useResource(
    () => api("/platform/launch/companies").catch(() => []),
    [],
  );
  const [dialog, setDialog] = useState(null),
    [editing, setEditing] = useState(null),
    [base, setBase] = useState("std:invoice-classic"),
    [industries, setIndustries] = useState([]);
  const done = () => {
    setDialog(null);
    toast(dt("saved"));
    catalog.reload();
  };
  if (editing)
    return (
      <div className="ds-stack">
        <p>
          <Button
            onClick={() => {
              setEditing(null);
              catalog.reload();
            }}
          >
            {dt("back")}
          </Button>
        </p>
        <Choices
          legend={dt("collections")}
          values={industries}
          onChange={setIndustries}
          options={options("industry", INDUSTRIES)}
        />
        <TemplateEditor
          key={editing.id}
          global
          template={editing}
          path={`${ADMIN}/templates/${editing.id}`}
          previewEndpoint={`${ADMIN}/preview`}
          extra={{ industries }}
        />
      </div>
    );
  return (
    <section className="px-card ds-panel">
      <h2>{dt("adminTitle")}</h2>
      <p className="px-muted">{dt("adminHint")}</p>
      <StateView resource={catalog}>
        {({ standard, global, plans }) => (
          <>
            <div>
              <Button
                onClick={() => {
                  setIndustries(["general"]);
                  setDialog({ create: true });
                }}
              >
                {dt("newGlobal")}
              </Button>
            </div>
            <div className="lx-table-wrap">
              <table className="lx-table">
                <thead>
                  <tr>
                    <th scope="col">{dt("template")}</th>
                    <th scope="col">{dt("documentType")}</th>
                    <th scope="col">{dt("collections")}</th>
                    <th scope="col">{dt("availability")}</th>
                    <th scope="col">{text("common.actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {[...global, ...standard].map((t) => (
                    <tr key={t.key ?? t.id}>
                      <td>
                        {nameOf(t)}
                        <small className="px-muted">
                          {t.key
                            ? dt("standardTemplate")
                            : `${dt("globalTemplate")} · ${t.currentVersion ? dt("version", { n: t.currentVersion }) : dt("draft")}`}
                        </small>
                      </td>
                      <td>{dt(`kind.${t.kind}`)}</td>
                      <td>{t.industries.map((i) => dt(`industry.${i}`)).join(", ")}</td>
                      <td>
                        {!t.active
                          ? dt("asset.INACTIVE")
                          : [
                              ...plans.filter((p) => t.planKeys.includes(p.key)).map((p) => p.name),
                              ...(companies.data ?? [])
                                .filter((c) => t.organizationIds.includes(c.id))
                                .map((c) => c.name),
                            ].join(", ") || dt("asset.ACTIVE")}
                      </td>
                      <td>
                        <div className="ds-row">
                          <Button onClick={() => setDialog({ preview: t })}>{dt("preview")}</Button>
                          {!t.key && (
                            <Button
                              onClick={() => {
                                setIndustries(t.industries);
                                setEditing(t);
                              }}
                            >
                              {dt("edit")}
                            </Button>
                          )}
                          <Button onClick={() => setDialog({ availability: t })}>
                            {dt("availability")}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {dialog?.availability && (
              <AvailabilityDialog
                template={dialog.availability}
                plans={plans}
                companies={companies.data ?? []}
                onDone={done}
                onClose={() => setDialog(null)}
              />
            )}
            {dialog?.preview && (
              <Dialog title={nameOf(dialog.preview)} onClose={() => setDialog(null)} wide>
                <LivePreview
                  kind={dialog.preview.kind}
                  layout={dialog.preview.layout ?? dialog.preview.draft}
                  language="fr"
                  endpoint={`${ADMIN}/preview`}
                />
              </Dialog>
            )}
            {dialog?.create && (
              <NameDialog
                title={dt("newGlobal")}
                initial=""
                confirm={dt("createTemplate")}
                onClose={() => setDialog(null)}
                onConfirm={async (name) => {
                  const row = await post(`${ADMIN}/templates`, { baseKey: base, name, industries });
                  setDialog(null);
                  setEditing(row);
                }}
              >
                <Pick
                  label={dt("baseTemplate")}
                  value={base}
                  onChange={setBase}
                  options={standard.map((t) => ({ value: t.key, label: nameOf(t) }))}
                />
                <Choices
                  legend={dt("collections")}
                  values={industries}
                  onChange={setIndustries}
                  options={options("industry", INDUSTRIES)}
                />
              </NameDialog>
            )}
          </>
        )}
      </StateView>
    </section>
  );
}

const DEFAULT_POLICY = {
  kinds: KINDS,
  maxTemplates: 2,
  maxStamps: 1,
  maxSignatures: 0,
  advancedLayout: false,
  establishmentBranding: false,
  approvals: false,
};
/** Document Studio part of a plan. Without it, the plan keeps the default limits of its tier. */
export function PlanStudioFields({ value, onChange }) {
  const set = (key) => (next) => onChange({ ...value, [key]: next });
  return (
    <fieldset className="ds-choices ds-panel">
      <legend>{dt("planLimits")}</legend>
      <Toggle
        label={dt("planCustom")}
        checked={!!value}
        onChange={(on) => onChange(on ? DEFAULT_POLICY : undefined)}
      />
      {value && (
        <>
          <Choices
            legend={dt("documentType")}
            values={value.kinds}
            onChange={set("kinds")}
            options={options("kind", KINDS)}
          />
          <div className="ds-pair">
            {[
              ["maxTemplates", "planTemplates"],
              ["maxStamps", "planStamps"],
              ["maxSignatures", "planSignatures"],
            ].map(([key, label]) => (
              <Entry
                key={key}
                label={dt(label)}
                hint={dt("emptyUnlimited")}
                type="number"
                min={0}
                max={1000}
                value={value[key] ?? ""}
                onChange={(v) => set(key)(v === "" ? null : Number(v))}
              />
            ))}
          </div>
          {[
            ["advancedLayout", "planAdvanced"],
            ["establishmentBranding", "planBranding"],
            ["approvals", "planApprovals"],
          ].map(([key, label]) => (
            <Toggle key={key} label={dt(label)} checked={value[key]} onChange={set(key)} />
          ))}
        </>
      )}
    </fieldset>
  );
}
