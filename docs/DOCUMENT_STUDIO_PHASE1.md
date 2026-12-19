# Operix Document Studio – Phase 1 report

FR: **Documents personnalisés** · EN: **Document Studio**
Branch `feat/document-studio`, up to date with `main` at `17490bc`. December 16, 2026; updated December 19, 2026.

**Status: built and tested locally. Not merged, not migrated on any shared database, not deployed.**

All names, logos, stamps, signatures, numbers and phone numbers in templates, tests, screenshots and
sample files are invented. The reference images were used only to understand common layouts.

## 1. Status by phase

| Phase | Content | Status |
| --- | --- | --- |
| 1. Core personalization | Identity, templates, quotation, pro forma, invoice, payment receipt, stamps, signatures, PDF, numbering, sharing, plan limits, GHT catalog | Built and tested on the branch |
| 2. Operational documents | Purchase orders, delivery notes, cash vouchers, credit notes, custom fields, template approval, sector templates | Not started |
| 3. GHT printing | Printed-book orders, proofs, production, reserved number ranges | Not started. The menu entry is not shown |
| 4. Advanced | Free-form visual editor, QR verification, API, automation | Not started |

No artificial intelligence is used.

**Decision of December 19, 2026:** the owner chose Document Studio as the single document system (section 12).
What pull request 52 did better is now part of it: its four styles, company lines, pictures, the named signer,
free signature labels and page-filling rows.

## 2. Audit of what existed

| Area | Before | Decision |
| --- | --- | --- |
| Quotations | Server-calculated lines, tax and status | Reused as the source of quotations and pro formas |
| Invoices, payments, receipts | Transactional finance services, exact decimals, independent verification, allocations | Reused unchanged as the only source of values |
| "Documents & sales" screen | HTML preview printed by the browser, fixed layout | Kept. It links to the personalized document |
| PDF | No generator. The worker render job is a disabled placeholder | Added PDF generation inside the API, without a browser or a queue |
| Branding | A logo and a few texts in `Organization.settings` | Replaced by a versioned identity; the old screen reads it, then links to it |
| File storage | No object storage. Payment evidence is encrypted in PostgreSQL | Same method for logos, stamps and signatures |
| Plans | `SubscriptionPlan.entitlements`, enforced by the API | Extended with one optional `documentStudio` part |
| Numbering | Atomic `DocumentSequence` | Extended with prefixes per company and establishment |
| Sharing | Revocable, expiring, hashed links | Extended to personalized documents |
| Authorization | Roles × modules × plan × establishment × data scope | Reused; eight permissions added |

Two existing defects were found by the new tests and fixed, because issuing depends on them:

- Concurrent number allocation could return error 500. PostgreSQL serialization failures raised by raw
  queries were not retried (`platform/transaction.ts`).
- A request above the size limit returned error 500 instead of 413 (`platform/api-exception.filter.ts`).

`main` can now find a customer by receipt number. That search was extended to receipts that carry a company
prefix, such as `REC-2026-000001` (`resources/resources.service.ts`).

## 3. Architecture

```
record (quotation / issued invoice / verified payment)
        │ read by the existing services, with the user's permissions and establishments
        ▼
values + company identity + published template ──► layout engine ──► drawing (text, lines, images)
                                                                        ├─► PDF (embedded fonts)
                                                                        └─► screen and print (SVG)
```

- **One layout engine** computes the pages. The PDF, the preview and the browser print are the same drawing.
- **An issued document stores its values, its drawing and a SHA-256 hash.** Downloading or reprinting
  redraws the stored pages; it never recalculates.
- **Backend** (`backend/apps/api/src/documents/`): `schema` (validation), `layout`, `text` (French/Arabic
  shaping), `words` (amounts in words), `pdf`, `catalog` (21 standard templates), `policy` (plan limits),
  `assets`, `studio`, `issue`, `studio.controller`.
- **Frontend** (`src/pilot/screens/studio*.jsx`): loaded on demand, so other screens do not download it.
- **Fonts**: Noto Sans, Montserrat, PT Serif, Cairo and Noto Naskh Arabic, under the SIL Open Font License.
- **New API dependencies**: `pdfkit` and `bidi-js`.

## 4. Database changes

Migration `20261215120000_document_studio`. It only adds; no existing column or row is removed.

| Table | Purpose |
| --- | --- |
| `BrandProfile` | Versioned identity of the company or of one establishment |
| `DocumentAsset`, `DocumentAssetVersion` | Logos, pictures, stamps and signatures; images encrypted with AES-256-GCM |
| `DocumentAssetGrant` | People allowed to use a stamp or signature |
| `DocumentAssetUse` | Register of requests, decisions and uses |
| `DocumentTemplate`, `DocumentTemplateVersion` | Drafts and published versions (company or global) |
| `DocumentTemplateDefault`, `DocumentTemplatePolicy` | Company default; GHT availability |
| `DocumentNumberScheme` | Prefix per document type and establishment |
| `IssuedDocument` | Immutable issued documents |

Rules enforced by PostgreSQL itself, not only by the application:

- an issued document cannot be changed or deleted; it can be voided once, with a person, date and reason;
- published template versions and image versions cannot be changed;
- one valid document per source record, and no duplicate number;
- the person who requests a signature cannot approve it;
- the register of uses cannot be rewritten;
- a GNF total cannot have decimals.

The migration also extends the existing share-link rule to the new document type, and adds the new
permissions to **protected system roles** of existing companies. Custom roles are not changed.

On December 19 the migration file itself was edited to accept the new image type `PHOTO`. This was done in place,
not with a second migration, because it has never been applied to any shared database. Anyone who reviewed the
file before that date should read it again.

## 5. Template schema

A template is a validated structure (`schema.ts`, version 1), never HTML or code. Unknown keys are refused.

| Part | Options |
| --- | --- |
| `page` | A4, A5, A6, DL, 80 mm, 58 mm, custom size; orientation; margins; 1–4 copies per sheet |
| `theme` | Company or fixed colors; 3 font styles; text size; border; spacing |
| `header` | 4 arrangements; logo position and size; slogan, contacts, NIF/RCCM, Arabic name, second logo |
| `title` | 4 styles and alignment |
| `blocks` | Number and dates, customer, items (optionally with empty rows to the end of the page), totals, amount in words, payment details, payment methods, bank, note, signatures (with own captions and printed names), company lines, pictures, space |
| `footer`, `watermark` | Text, terms, page numbers; company text or logo |

Protected content: totals, lines, number, customer and payment details cannot be removed from the types that
need them. Financial columns cannot be renamed. An invoice always shows NIF and RCCM. A discount is always
printed when it exists.

**Company lines** (for example "Chantier", "Surface"): a template names up to 3; their values are typed when a document
is issued and stored with it. They are plain text, one line of at most 200 characters, and can never change an amount.
A payment receipt has none. **Pictures**: up to 3, kept with the company identity and managed like the logo, printed
by templates that have a Pictures section. **Page-filling rows** are only added when the document stays on one page,
and never on a till roll. Standard templates contain no company lines and no names.

## 6. Plan limits

Proposed defaults. GHT can change them per plan in "Plans & prices". **These commercial values need GHT's confirmation.**

| | Starter | Professional | Business | Enterprise |
| --- | --- | --- | --- | --- |
| Document types | 4 | 4 | 4 | 4 |
| Custom templates | 2 | 10 | 30 | Unlimited |
| Stamps | 1 | 3 | 10 | Unlimited |
| Signatures | 0 | 2 | 10 | Unlimited |
| Advanced layout | – | Yes | Yes | Yes |
| Identity per establishment | – | – | Yes | Yes |
| Approvals | – | – | Yes | Yes |

The API enforces these limits. After a downgrade, issued documents stay readable and downloadable, and
templates beyond the limit stay stored but cannot be used. Pilot companies without a commercial plan keep
full access, as for the rest of Operix.

## 7. Roles and permissions

| Permission | Owner, admin | Branch manager | Finance manager | Accountant | Sales manager | Sales rep. |
| --- | --- | --- | --- | --- | --- | --- |
| `documents.issue` | Yes | Yes | Yes | Yes | Yes | Yes |
| `documents.void` | Yes | – | Yes | – | – | – |
| `documents.stamps.apply` | Yes | Yes | Yes | Yes | Yes | – |
| `documents.signatures.apply` | Yes | – | Yes | – | Yes | – |
| `documents.templates.manage` | Yes | – | – | – | – | – |
| `documents.brand.manage` | Yes | – | – | – | – | – |
| `documents.assets.manage` | Yes | – | – | – | – | – |
| `documents.numbering.manage` | Yes | – | – | – | – | – |

To apply a stamp or signature, a person needs **all** of: the permission, a personal assignment, an active
image, an allowed document type and establishment, and, when required, the approval of another person. The
owner has no exception. A signature is an image; the screens state that it is not a certified electronic signature.

## 8. Screenshots and sample files

| Screen | File |
| --- | --- |
| Template library | [library](document-studio/03-library.png) |
| Editor with live preview | [editor](document-studio/04-editor.png) · [on a phone](document-studio/14-phone-editor.png) |
| Company identity, with pictures | [identity](document-studio/02-identity.png) |
| Stamps and signatures | [stamps](document-studio/05-stamps-signatures.png) |
| Issuing, with a company line | [issue](document-studio/07-issue.png) |
| Issued invoice, voided invoice | [issued](document-studio/08-issued-document.png) · [voided](document-studio/11-voided.png) |
| Receipt for a partial payment | [receipt](document-studio/09-receipt.png) |
| GHT catalog | [catalog](document-studio/15-ght-templates.png) |

Sample PDFs are in [`document-studio/samples`](document-studio/samples), including the four styles taken from pull
request 52 (`invoice-carnet-fr-sample-lines`, `invoice-cadre`, `invoice-sobre`, `invoice-bandeau`, `receipt-cadre`).

## 9. Test results

Run locally on December 19, 2026, on this branch with `main` at `17490bc` merged, after the work taken from pull
request 52 was added. GitHub's checks have not run, because the branch is not pushed.

| Check | Result |
| --- | --- |
| Backend build, lint, format, types | Passed (format after one test file was reformatted) |
| Unit tests | 258 of 258 (210 API, 44 permissions, 4 validation) |
| `test:qa` (integration, roles, tenants) | 159 of 159 |
| `test:launch`, platform part | 29 of 29 |
| `test:launch`, Document Studio part | 26 of 26 |
| `test:p0` (includes migration rehearsal) | 27 of 27 |
| `test:e2e` (runs the same 27 tests as `test:p0`) | 27 of 27 |
| `test:pilot` | 53 of 53 |
| Multi-role migration, translations, public pricing, frontend build | Passed |
| `npm audit` (frontend) | 0 vulnerabilities |
| `pnpm audit` (backend) | 17 (2 low, 15 moderate), the same 17 as on `main`; this branch adds none |
| Main browser suite | 37 of 38, then 38 of 38 when run again (see below) |
| Browser suites: commercial, launch, system | 2 of 2, 4 of 4, 3 of 3 |
| Document Studio browser suite, under the production security policy | 11 of 11 |
| API Docker image: PDFs rendered inside it, read-only and offline | 26 of 26 on December 17; not run again |

The Document Studio browser suite now also uploads a picture, adds a company line to a template, types its value
when issuing and checks that it is stored in the document.

The multi-role test of the main browser suite failed once again on December 19: the role menu offered only
"Administrator". It passed when run again. It failed the same way once on December 17. It involves no Document
Studio code, and the cause was not found.

**One instability is not explained.** Over 16 runs of the Document Studio browser suite on December 16, 14
passed completely and 2 did not:

- one run stopped after 4 of its 11 tests, without an error and with a success code;
- one run failed because the page after sign-in did not appear within 5 seconds.

Neither came back in the 14 runs that followed (12 on December 16 and 17, 2 on December 19), 8 of them with detailed logging. The waiting time is now 10 seconds, as in the main
browser suite, but this is not a proven fix. When reading the GitHub result, check that it says **11 passed**.

**Not run:** the deployment tests in `deploy/tests`, the updated PostgreSQL image, the live site,
physical printers, Safari and Firefox.


### Financial integrity

Checked against the database, comparing all invoices, payments, allocations, stock movements and business
records before and after:

- preview, blank stationery, issue, download, share and void change none of them;
- printed totals equal the recorded totals; amounts are never calculated with floating-point numbers;
- each partial payment has its own receipt, with the balance at that moment;
- an unverified payment has no receipt; a pro forma creates neither an invoice nor revenue;
- simultaneous requests produce one document, and simultaneous numbering gives consecutive unique numbers;
- identity, logo and template changes leave issued documents identical.

### Tenant isolation

Another company receives "not found" for documents, PDFs, images, templates and approvals, and cannot use them
by sending their identifiers. Establishment restrictions apply to sources, lists and downloads. Global
templates contain no company data. A shared link opens one document, and stops working when revoked or expired.

## 10. Known limits

- The editor uses lists, choices and up/down buttons. Dragging is planned for Phase 4.
- Arabic covers the company name, slogan, address and the document labels. Arabic documents
  print the amount in words in French, the legal language.
- WhatsApp and email open the user's own application with the link. Operix does not send the message itself.
- The screens were tested in Microsoft Edge (Chromium). Physical printers, Safari and Firefox were not tested.
- Documents issued before this feature are not converted; they keep their current preview.

## 11. Before this can go live

1. **Confirm the plan limits** in section 6.
2. **Approve the migration.** Merging to `main` applies it to the live database: the release script takes a backup,
   stops Operix, then migrates. Once applied, the script refuses to return to the previous version
   automatically, because the database structure has changed.
3. **Check the encryption key.** Logos, stamps and signatures use a key derived from
   `OPERIX_PAYMENT_EVIDENCE_KEY`, which `main` already supplies to the API. Without it, uploads are refused.
   If it is lost or replaced, stored images cannot be read: keep it in the encrypted backup procedure.
4. **One document system:** done. The owner chose Document Studio and pull request 52 was closed on December 19, 2026.
5. **Approve the merge.** Every push to `main` publishes and deploys once the checks pass, so merging is a
   deployment. The release order is correct for this change: migration first, then the API and the screens together.
6. The open items of the launch itself (deployment approval, API host routing, disabled worker) are unchanged
   by this work; see [the stabilization notes](SAME_DAY_STABILIZATION_20261213.md).

## 12. Overlap with pull request 52

[Pull request 52](https://github.com/Kienda/Operix/pull/52) (`feat/document-designs`, `6b31d20`) also
lets companies design their invoices and receipts. It was read and compared, not changed or merged, and was closed on December 19, 2026.

| | Pull request 52 | Document Studio |
| --- | --- | --- |
| Purpose | One better-looking printed view | Templates, official PDF, stamps, control and limits |
| Documents | Invoice, receipt; the new look also applies to the other existing printed types and blank forms | Quotation, pro forma, invoice, payment receipt |
| Designs | 4 styles, 2 colors | 21 standard templates (including the same 4 styles), editable section by section, with versions |
| Paper | A4, A5, receipt, thermal | A4, A5, A6, DL, 80 mm, 58 mm, custom, several copies per sheet |
| Only there | Labour button | Stamps and signatures with rights and approval, establishment identity, numbering, voiding, Arabic documents, watermark, plan limits, GHT catalog |
| Output | Browser printing only | PDF from the server, and browser printing |
| Storage | `Organization.settings` and the invoice's own data. No migration | 11 tables. Migration needed |
| What stays fixed after issuing | The values and the chosen design. The drawing is redone by the current code | The values and the exact drawing, protected by the database |
| Older documents | Shown in the new "Carnet" look | Unchanged |
| Amount in words | In the browser | On the server, stored in the document |

**Amount in words.** Both versions were run on 12,666 amounts in GNF, USD and EUR, in French and English. They
differ on 4, all whole millions or billions of euros in French: pull request 52 writes "Un million de euros"; the correct form is
"Un million d’euros". GNF and USD amounts are identical.

**Merging both as they are.** Git reports one conflict, in `src/pilot/screens/commercial.jsx`. There is also a
problem Git does not report: once a company has saved its identity in Document Studio, the identity is edited only
there. The design form of pull request 52 saves through the old route, so its changes would be refused, or
appear saved but be dropped. The two must not be merged without fixing this.

### Recommendation

Keep **Document Studio as the single system**, because only it provides real PDFs, frozen documents, controlled
stamps and signatures, and limits per plan. Bring in what pull request 52 does better:

1. add its four styles (Carnet, Cadre, Sobre, Bandeau) as standard templates;
2. add company lines, pictures, the named signer, free signature labels and page-filling rows to the template schema;
3. keep one amount-in-words function, the server's;
4. keep the "Documents & sales" preview for quick viewing, without a second design form;
5. then close pull request 52.

**Decided on December 19, 2026: Document Studio.** Steps 1 to 4 are done on this branch:

1. Carnet, Cadre, Sobre and Bandeau are standard templates for invoices and receipts (8 templates, 21 in all);
2. company lines, pictures, the named signer, free signature labels and page-filling rows are part of the template schema,
   the editor, the identity screen and the issue screen;
3. the server's amount in words is the only one, since pull request 52 is not merged;
4. the "Documents & sales" preview is unchanged and has no second design form.

Not brought over: pull request 52's labour button. Step 5 is done: pull request 52 was closed on December 19, 2026, at the owner's request. Its branch was kept.

