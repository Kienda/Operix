# Password visibility UI

The shared `src/pilot/password-input.jsx` component adds an independent, hidden-by-default eye toggle to activation, password reset, login, existing-account invitation acceptance, and MFA setup/disable password fields in the active Operix app. The existing reset flow also handles password changes; there is no separate authenticated change-password form to modify.

Buttons use `type="button"`, translated Show password / Hide password accessible names, linked input IDs, keyboard interaction and explicit visible focus outlines. Eye/EyeOff icons follow the current visibility state. Only the input type changes: values, handlers, autocomplete, required flags and each form's existing minimum/maximum lengths are preserved. Password lock icons and padding remain stable while visible; colors use existing navy/teal tokens. No backend or authentication workflow changes are part of this UI update.

Verification: all 8 focused Playwright tests passed. `npm run build`, `npm run check:i18n`, and `npx playwright test e2e/password-visibility.spec.mjs`. The focused suite covers desktop (1365 x 900) and mobile (390 x 844), default concealment, reveal/hide, independent fields, preserved values, Eye/EyeOff state, keyboard focus/Enter/Space, no accidental form submission, 12-character new-password validation, confirmation mismatch, login validation, account-security forms and page overflow.

These are UI tests with intercepted authentication responses; they do not claim to retest backend authentication. The backend and all authentication handlers remain unchanged by this task. Test passwords are generated inside the browser and never passed to reporter assertions or logging. Traces, video and automatic screenshots are disabled, all explicit screenshots redact input text areas even when revealed (leaving the eye buttons visible), and inputs are cleared in teardown before failure context capture. Screenshots and the saved HTML report are in `e2e/evidence/password-visibility/`.

No deployment was performed.
