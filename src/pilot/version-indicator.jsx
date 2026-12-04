import React, { useEffect, useState } from "react";
import { api } from "./api.js";
import { st } from "./system-i18n.js";
import { frontendRelease } from "./release.js";
import "./screens/system.css";
export function VersionIndicator({ session }) {
  const [identity, setIdentity] = useState(null);
  useEffect(() => {
    let active = true;
    setIdentity(null);
    if (
      !session.mfaEnrollmentRequired &&
      session.permissions.includes("platform.health.view")
    )
      api(`/admin/system/identity?buildId=${frontendRelease.buildId}`)
        .then((v) => {
          if (active) setIdentity(v);
        })
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [
    session.organization.id,
    session.user.id,
    session.role?.id,
    session.mfaEnrollmentRequired,
    session.permissions.join(","),
  ]);
  const body = (
    <>
      <span>
        Operix{" "}
        {frontendRelease.version
          ? `v${frontendRelease.version}`
          : st("unknown")}
      </span>
      {identity && (
        <small>
          {st(identity.environment ?? "unknown")} · {st("build")}{" "}
          {identity.frontend?.commitSha?.slice(0, 7) ?? st("unknown")}
        </small>
      )}
    </>
  );
  return identity ? (
    <a className="px-version" href="/admin/system">
      {body}
    </a>
  ) : (
    <div className="px-version">{body}</div>
  );
}
