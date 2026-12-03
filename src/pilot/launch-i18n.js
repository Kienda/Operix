import { getLanguage } from "./i18n.js";
import { launchCatalogs } from "./launch-messages.js";
export { launchCatalogs } from "./launch-messages.js";
export const lt = (key) =>
  launchCatalogs[getLanguage()]?.[key] ?? launchCatalogs.en[key] ?? key;
