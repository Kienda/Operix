import { getLanguage } from "./i18n.js";
import { commercialMessages } from "./commercial-messages.js";

export const ct = (key, language = getLanguage()) =>
  commercialMessages[language]?.[key] ?? commercialMessages.en[key] ?? key;
