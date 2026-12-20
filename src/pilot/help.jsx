import React, { useEffect, useRef, useState } from "react";
import { CircleHelp, X } from "lucide-react";
import { getLanguage, t } from "./i18n.js";
import { topicsFor } from "./help-guide.js";

function Picture({ topic, language }) {
  const [missing, setMissing] = useState(false);
  if (!topic.picture || missing) return null;
  return (
    <img
      className="px-help-picture"
      src={`/guide/${topic.id}-${language}.jpg`}
      alt={t("help.pictureAlt", { name: t(topic.label) })}
      loading="lazy"
      onError={() => setMissing(true)}
    />
  );
}

function Topic({ topic, language, open }) {
  return (
    <details className="px-help-topic" open={open} data-topic={topic.id}>
      <summary>{t(topic.label)}</summary>
      <p>{topic.intro[language]}</p>
      {topic.steps.length > 0 && (
        <ol>
          {topic.steps.map((s) => (
            <li key={s.en}>{s[language]}</li>
          ))}
        </ol>
      )}
      <Picture topic={topic} language={language} />
    </details>
  );
}

/** A Help button on every page. It explains only what this person can open and do. */
export function HelpButton({ session, path }) {
  const dialog = useRef(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);
  const language = getLanguage() === "en" ? "en" : "fr";
  const topics = topicsFor(session);
  const current =
    topics.find((topic) => path === topic.path || path.startsWith(`${topic.path}/`)) ??
    topics[0];
  const others = topics.filter((topic) => topic !== current);
  return (
    <>
      <button
        type="button"
        className="px-help-btn"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
      >
        <CircleHelp aria-hidden="true" />
        <span>{t("help.button")}</span>
      </button>
      <dialog
        ref={dialog}
        className="px-help"
        aria-labelledby="px-help-title"
        onClose={() => setOpen(false)}
        onClick={(e) => e.target === e.currentTarget && setOpen(false)}
      >
        {open && (
          <div className="px-help-body">
            <header>
              <h2 id="px-help-title">{t("help.title")}</h2>
              <button
                type="button"
                className="px-icon-btn"
                onClick={() => setOpen(false)}
                aria-label={t("common.close")}
              >
                <X aria-hidden="true" />
              </button>
            </header>
            <p className="px-muted">{t("help.subtitle")}</p>
            {current && (
              <section aria-label={t("help.thisPage")}>
                <h3>{t("help.thisPage")}</h3>
                <Topic topic={current} language={language} open />
              </section>
            )}
            {others.length > 0 && (
              <section aria-label={t("help.otherTopics")}>
                <h3>{t("help.otherTopics")}</h3>
                {others.map((topic) => (
                  <Topic key={topic.id} topic={topic} language={language} open={false} />
                ))}
              </section>
            )}
            <p className="px-help-more">{t("help.more")}</p>
          </div>
        )}
      </dialog>
    </>
  );
}
