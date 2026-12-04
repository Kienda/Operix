import { getLanguage } from "./i18n.js";
import { systemMessages } from "./system-messages.js";
export const st = (key) => systemMessages[getLanguage()][key] ?? key;
