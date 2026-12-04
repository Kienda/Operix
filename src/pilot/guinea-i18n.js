import { getLanguage } from "./i18n.js";
import { guineaMessages } from "./guinea-messages.js";
export const gt = (key) => guineaMessages[getLanguage()][key] ?? key;
