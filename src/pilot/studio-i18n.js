import { getLanguage } from "./i18n.js";
import { studioMessages } from "./studio-messages.js";

export const dt = (key, values = {}) =>
  (studioMessages[getLanguage()]?.[key] ?? studioMessages.en[key] ?? key).replace(
    /\{(\w+)\}/g,
    (all, name) => values[name] ?? all,
  );
export const options = (prefix, values) =>
  values.map((value) => ({ value, label: dt(`${prefix}.${value}`) }));
