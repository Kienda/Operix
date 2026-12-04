import React, { useEffect, useState } from "react";
import { api } from "../api.js";
import { getLanguage } from "../i18n.js";
import { st } from "../system-i18n.js";
import "./system.css";
import { frontendRelease } from "../release.js";
const display = (value) =>
  value == null || value === "" ? st("unknown") : String(value);
const date = (value) =>
  value
    ? new Date(value).toLocaleString(getLanguage() === "fr" ? "fr-FR" : "en-US")
    : st("unknown");
function Badge({ value }) {
  return (
    <span className={`px-system-badge ${value}`}>{st(value ?? "unknown")}</span>
  );
}
export default function SystemInformation() {
  const [data, setData] = useState(null),
    [error, setError] = useState(false),
    [loading, setLoading] = useState(true),
    [copyState, setCopyState] = useState("");
  const [page, setPage] = useState(1),
    [environment, setEnvironment] = useState(""),
    [result, setResult] = useState(""),
    [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    const query = new URLSearchParams({
      page: String(page),
      environment,
      result,
    });
    query.set("buildId", frontendRelease.buildId);
    api(`/admin/system/status?${query}`)
      .then((v) => {
        if (active) setData(v);
      })
      .catch(() => {
        if (active) {
          setError(true);
          setData(null);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, environment, result, revision]);
  async function copy(value) {
    try {
      await navigator.clipboard.writeText(value);
      setCopyState("copied");
    } catch {
      setCopyState("copyFailed");
    }
  }
  return (
    <section className="px-system">
      <header>
        <h1>{st("title")}</h1>
        <div className="px-system-actions">
          <button
            className="px-btn px-btn-secondary"
            disabled={loading}
            onClick={() => setRevision((v) => v + 1)}
          >
            {st("refresh")}
          </button>
          <button
            className="px-btn px-btn-secondary"
            disabled={!data}
            onClick={() =>
              copy(
                JSON.stringify(
                  { frontend: data.frontend, backend: data.backend },
                  null,
                  2,
                ),
              )
            }
          >
            {st("copy")}
          </button>
          <button
            className="px-btn px-btn-secondary"
            disabled={!data?.backend.releaseId}
            onClick={() => copy(data.backend.releaseId)}
          >
            {st("copyId")}
          </button>
        </div>
        <p role="status">{copyState && st(copyState)}</p>
      </header>
      {loading && <p role="status">{st("loading")}</p>}
      {error && <p role="alert">{st("error")}</p>}
      {data && (
        <>
          <p>
            {st("refreshedAt")}: {date(data.refreshedAt)}
          </p>
          <div className="px-system-warnings" role="status">
            {[
              ...data.warnings,
              ...(data.journal.status === "unknown" ? ["journalUnknown"] : []),
            ].map((w) => (
              <p key={w}>{st(w)}</p>
            ))}
          </div>
          <section className="px-system-card">
            <h2>{st("application")}</h2>
            <dl>
              {[
                "version",
                "environment",
                "frontendVersion",
                "backendVersion",
                "commitSha",
                "releaseId",
                "buildTime",
                "deployedAt",
              ].map((key) => (
                <div key={key}>
                  <dt>{st(key)}</dt>
                  <dd>
                    {key === "frontendVersion"
                      ? display(data.frontend.version)
                      : key.endsWith("Time") || key === "deployedAt"
                        ? date(data.backend[key])
                        : key === "environment"
                          ? st(data.backend[key] ?? "unknown")
                          : display(data.backend[key])}
                  </dd>
                </div>
              ))}
              <div>
                <dt>{st("migrationStatus")}</dt>
                <dd>
                  <Badge value={data.migrationStatus} />
                </dd>
              </div>
            </dl>
          </section>
          <div className="px-system-grid">
            {["services", "capabilities"].map((group) => (
              <section className="px-system-card" key={group}>
                <h2>{st(group)}</h2>
                <dl>
                  {Object.entries(data[group]).map(([key, value]) => (
                    <div key={key}>
                      <dt>{st(key)}</dt>
                      <dd>
                        <Badge value={value} />
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
          <section className="px-system-card">
            <h2>{st("releases")}</h2>
            <dl>
              {[
                "latestVerified",
                "latestPublished",
                "lastSuccessfulDeployment",
              ].map((key) => (
                <div key={key}>
                  <dt>{st(key)}</dt>
                  <dd>
                    {data[key] ? (
                      <>
                        {data[key].metadata.version} ·{" "}
                        {data[key].metadata.releaseId}
                        <br />
                        {date(data[key].at)}
                      </>
                    ) : (
                      st("unknown")
                    )}
                  </dd>
                </div>
              ))}
              <div>
                <dt>{st("deploymentStatus")}</dt>
                <dd>
                  <Badge value={data.deploymentStatus} />
                </dd>
              </div>
              <div>
                <dt>{st("versionsMatch")}</dt>
                <dd>
                  {st(
                    data.versionsMatch == null
                      ? "unknown"
                      : data.versionsMatch
                        ? "yes"
                        : "no",
                  )}
                </dd>
              </div>
            </dl>
          </section>
          <section className="px-system-card">
            <h2>{st("history")}</h2>
            <div className="px-system-actions">
              <label>
                {st("environment")}
                <select
                  aria-label={st("environment")}
                  value={environment}
                  onChange={(e) => {
                    setPage(1);
                    setEnvironment(e.target.value);
                  }}
                >
                  {["", "development", "test", "staging", "production"].map(
                    (v) => (
                      <option key={v} value={v}>
                        {st(v || "all")}
                      </option>
                    ),
                  )}
                </select>
              </label>
              <label>
                {st("result")}
                <select
                  aria-label={st("result")}
                  value={result}
                  onChange={(e) => {
                    setPage(1);
                    setResult(e.target.value);
                  }}
                >
                  {["", "succeeded", "failed", "started"].map((v) => (
                    <option key={v} value={v}>
                      {st(v || "all")}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="px-system-table">
              <table>
                <thead>
                  <tr>
                    {[
                      "version",
                      "releaseId",
                      "commitSha",
                      "environment",
                      "phase",
                      "at",
                      "publishedAt",
                      "deployedAt",
                      "result",
                      "verification",
                      "initiator",
                      "rollback",
                    ].map((k) => (
                      <th key={k}>{st(k)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.history.items.map((e) => (
                    <tr key={e.eventId}>
                      <td>{e.metadata.version}</td>
                      <td title={e.metadata.releaseId}>
                        {e.metadata.releaseId.slice(0, 7)}…
                        {e.metadata.releaseId.slice(40)}
                      </td>
                      <td title={e.metadata.commitSha}>
                        {e.metadata.commitSha.slice(0, 7)}
                      </td>
                      <td>{st(e.metadata.environment)}</td>
                      <td>{st(e.phase)}</td>
                      <td>{date(e.at)}</td>
                      <td>{date(e.publishedAt)}</td>
                      <td>{date(e.deployedAt)}</td>
                      <td>
                        <Badge value={e.result} />
                      </td>
                      <td>{st(e.verification)}</td>
                      <td>{display(e.initiator)}</td>
                      <td>{st(e.rollback)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!data.history.items.length && <p>{st("empty")}</p>}
            <div className="px-system-actions">
              <button
                className="px-btn px-btn-secondary"
                disabled={loading || page === 1}
                onClick={() => setPage((v) => v - 1)}
              >
                {st("previous")}
              </button>
              <span>
                {page} / {Math.max(1, Math.ceil(data.history.total / 20))}
              </span>
              <button
                className="px-btn px-btn-secondary"
                disabled={loading || page * 20 >= data.history.total}
                onClick={() => setPage((v) => v + 1)}
              >
                {st("next")}
              </button>
            </div>
          </section>
        </>
      )}
    </section>
  );
}
