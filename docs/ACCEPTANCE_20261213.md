# Operix business acceptance guide

Status: prepared for synthetic testing after technical deployment acceptance. This guide does not authorize real business operations. The currently deployed administration routing is still broken.

Use https://operix.globalhightech.com/login. Do not use the API hostname as a sign-in address. Obtain invitations through the authorized GHT administrator using an operator-controlled synthetic test mailbox. Set your own password from the invitation and complete required MFA. Do not share passwords, recovery links, codes or browser session exports. Local automated test accounts are disposable and are not live accounts.

Use names beginning `SYNTHETIC ACCEPTANCE` and a unique suffix per run, for example `SYNTHETIC ACCEPTANCE Retail 1213-A`. Use fictitious contacts and documents; enter no actual bank, employee, customer or mobile-money data. Every payment in these sessions is a simulated test transaction, with no actual transfer or claim of funds received.

## Session 1 — Platform administration

Role: authorized GHT Platform Super Admin; use a separate GHT finance operator for independent payment approval and a collector for cash collection.

1. Sign in and open **Administration GHT**. Open **Informations système**. Confirm the deployment-approved release identifier and matching frontend/backend identities. Stop and report any mismatch or repeated 404.
2. Open each tab: **Entreprises clientes**, **Offres et tarifs**, **Vérification des paiements**, **Collectes en espèces**, **Agents de collecte**, **Fonctionnalités entreprise**, **Recettes des abonnements**, **Historique d'audit**, **Paiements GHT**, **Politique commerciale**, **Demandes commerciales**. Expect records or a clear empty state, never a loading error disguised as empty data.
3. In **Offres et tarifs**, use an existing approved synthetic plan; do not change real commercial prices. Confirm prices remain private on the signed-out landing page.
4. In **Entreprises clientes**, enter the synthetic company name, unique workspace identifier, controlled administrator test email, subscription plan, industry, language and timezone. Click **Créer l’entreprise et inviter l’administrateur**. Expect one company, subscription invoice and invitation, without automatic paid status.
5. As the synthetic company administrator, open **Mon abonnement**, enter a unique reference such as `SYNTHETIC-BANK-1213-A`, and submit the synthetic payment reference. Test an optional synthetic evidence upload within the displayed size/type limits. Evidence alone must not activate a subscription.
6. As the independent GHT finance operator, open **Vérification des paiements**, check the synthetic invoice amount/reference, enter a verification note explicitly stating this is a simulation, and click **Vérifier la réception des fonds**. Expect the intended subscription activation and numbered receipt. Do not use this button for actual money without independent confirmation of receipt.
7. Check subscription revenue and audit history. Expect the confirmed subscription transaction only in platform revenue, with actor and timestamp. Reusing the same payment operation must not create a second receipt or second activation.
8. Test authorized-agent cash collection separately. Collection must remain outstanding until independently reconciled/remitted; a collector must not approve their own funds as received by GHT.

## Session 2 — Global High Tech operations

Roles: separate synthetic company Owner, Sales Representative and Employee. A platform account is not automatically a GHT company employee. An operator must first provision the synthetic GHT workspace and Guinea/USA establishments; this is not yet completed by the local browser suites.

1. As Owner, open **Équipe / Team**, invite the synthetic sales representative and employee through the invitation form. Expect invitations only, without public registration or passwords displayed. Activate each account from its test mailbox.
2. As Sales Representative, open **Clients / Customers**, click the create control, and register `SYNTHETIC ACCEPTANCE Print Customer`. Expect it to persist after refresh.
3. Open **Devis / Quotations**, create a GNF quotation with quantity `2`, unit price `10000`, zero discount and zero tax. Expected total: **20,000 GNF**. Save the draft, then **Mark as sent**. As Owner, open it and **Record acceptance**, giving a synthetic acceptance reason. The sales representative must not gain owner-only controls.
4. From the accepted quotation, click **Create project**, enter a synthetic printing project name and service, then **Save**. Start the project. Create a task for the activated employee. As Employee, verify only permitted records are visible and update the assigned task. As Owner, verify the update.
5. Open **Documents et ventes / Documents & sales**. Use **Émettre la facture / Issue invoice**, select the synthetic customer, and issue a 20,000 GNF invoice. Record a simulated 5,000 GNF advance, complete the required verification, and preview/print the receipt. Expected outstanding balance: **15,000 GNF**. Record and verify the simulated remainder; expected balance: zero. An unpaid invoice must not appear as collected cash.
6. Preview invoice and receipt in French and English, desktop and phone layouts. Use **Print / Save PDF** and check company/customer identity, number, dates, currency and totals. Try access as an unauthorized employee and signed-out browser; private document access must fail.
7. If inventory is enabled for this test workspace, use **Products & inventory**, **Create stock product** and **Receive stock** with synthetic quantities. Verify history and quantities. Do not treat this as acceptance of purchasing, allocation, production consumption or cash closing; those complete workflows remain pending.

Stop before real printing-production tracking, daily cash opening/closing, or monthly service renewals unless the technical acceptance report explicitly verifies that exact workflow. A backend test or generic record screen is insufficient.

## Session 3 — External customer onboarding

Roles: GHT commercial/platform operator, independent GHT finance operator, and an external synthetic company Owner in a separate browser profile.

1. Submit a synthetic demo/quote request on the public landing page using a controlled test mailbox. In **Demandes commerciales**, find it and update its permitted status/assignment.
2. Create a separate synthetic Guinean retailer workspace and subscription through Session 1. Use a distinct name, slug, mailbox and payment reference. Enable only agreed, implemented modules. Complete independent simulated payment verification and receipt generation.
3. Activate the external administrator invitation. Sign in as that administrator and confirm the workspace identity. Invite a synthetic employee, create a customer, quotation, invoice, simulated payment and receipt using Session 2's arithmetic.
4. Confirm the external company's dashboard and balances contain only its records. It must not see GHT administration, GHT company customers or another tenant's documents. A GHT company employee must not see the external workspace automatically.
5. With the authorized operator, test the subscription's renewal, upgrade/downgrade and expiry controls. Confirm agreed effective dates and read-only behavior without duplicate charges. These steps still require technical live validation; report any missing control rather than substituting an unrelated screen.

## Reporting a failure

Send the session/step number, role name, synthetic workspace name, time and timezone, page address without token/query secrets, action, expected result, actual error and a redacted screenshot. Do not send credentials, MFA codes, invitation/reset links, payment evidence with real details, or tokens. Keep the failed synthetic record available for investigation; do not repeatedly create duplicate payments to see whether it eventually succeeds.
