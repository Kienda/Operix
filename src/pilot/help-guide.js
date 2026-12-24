// Help guide: one topic per portal section. A topic is shown only to people who can open that
// section, and a step only to people allowed to do it. Button and menu names match the screens.
// Pictures in /guide come from a test company with invented data (npm run help:screenshots).

/** `step(fr, en, permission?)`: one instruction; hidden without the permission. */
const step = (fr, en, permission) => ({ fr, en, ...(permission ? { permission } : {}) });

export const HELP_TOPICS = [
  {
    id: "dashboard",
    path: "/dashboard",
    label: "nav.dashboard",
    picture: true,
    intro: {
      fr: "Le tableau de bord résume ce qui vous concerne aujourd’hui : ce qu’il faut traiter, les chiffres autorisés pour votre rôle et vos tâches ouvertes.",
      en: "The dashboard sums up what concerns you today: what needs attention, the figures your role may see and your open tasks.",
    },
    steps: [
      step(
        "« Rechercher », en haut de chaque page, retrouve un client, une facture ou un produit par son nom, son numéro ou son téléphone.",
        "“Search”, at the top of every page, finds a customer, invoice or product by name, number or phone.",
      ),
      step(
        "« À traiter » signale les factures en retard, les paiements à confirmer et les produits à réapprovisionner. Cliquez pour ouvrir la liste.",
        "“Needs your attention” points out overdue invoices, payments to confirm and products to restock. Click to open the list.",
        "invoices.view",
      ),
      step(
        "La liste « Mes tâches ouvertes » montre le travail qui vous est confié. Cliquez sur une tâche pour l’ouvrir.",
        "The “My open tasks” list shows work assigned to you. Click a task to open it.",
        "tasks.view",
      ),
      step(
        "Le menu de gauche ne contient que les espaces auxquels votre rôle donne accès. Sur téléphone, ouvrez-le avec le bouton ☰ en haut à gauche.",
        "The menu on the left only lists the areas your role can open. On a phone, open it with the ☰ button at the top left.",
      ),
    ],
  },
  {
    id: "customers",
    path: "/customers",
    label: "nav.customers",
    permission: "customers.view",
    picture: true,
    intro: {
      fr: "La liste des entreprises et des particuliers avec qui vous travaillez, par établissement.",
      en: "The companies and people you work with, by establishment.",
    },
    steps: [
      step(
        "Cherchez un client par nom, téléphone ou numéro de reçu dans « Rechercher », puis cliquez sur « Rechercher ».",
        "Find a customer by name, phone or receipt number in “Search”, then click “Search”.",
      ),
      step(
        "Pour ajouter un client, cliquez sur « Nouveau client », choisissez entreprise ou particulier, remplissez au moins le nom et enregistrez.",
        "To add a customer, click “New customer”, choose company or person, fill in at least the name and save.",
        "customers.create",
      ),
      step(
        "Ouvrez un client pour voir ses coordonnées, ses factures, ce qu’il doit, ses devis et ses projets. « Modifier » met à jour sa fiche.",
        "Open a customer to see their details, invoices, what they owe, quotations and projects. “Edit” updates their record.",
        "customers.update",
      ),
      step(
        "Depuis la fiche d’un client, « Nouveau projet » crée directement un projet pour lui.",
        "From a customer’s page, “New project” creates a project for them directly.",
        "projects.create",
      ),
    ],
  },
  {
    id: "leads",
    path: "/leads",
    label: "nav.leads",
    permission: "leads.view",
    picture: false,
    intro: {
      fr: "Les personnes et entreprises intéressées, avant qu’elles ne deviennent clientes.",
      en: "Interested people and companies, before they become customers.",
    },
    steps: [
      step(
        "Cliquez sur « Nouveau prospect » pour noter une personne intéressée, son téléphone et la valeur estimée.",
        "Click “New lead” to note an interested person, their phone and the expected value.",
        "leads.create",
      ),
      step(
        "Changez son étape dans la liste : « Contacté », « Prêt à acheter » ou « Perdu ».",
        "Change their stage in the list: “Contacted”, “Ready to buy” or “Lost”.",
        "leads.update",
      ),
      step(
        "Quand le prospect est « Prêt à acheter », « Convertir en client » crée sa fiche client.",
        "Once a lead is “Ready to buy”, “Make a customer” creates their customer record.",
        "leads.convert",
      ),
    ],
  },
  {
    id: "quotations",
    path: "/quotations",
    label: "nav.quotations",
    permission: "quotations.view",
    picture: true,
    intro: {
      fr: "Préparez, envoyez et suivez vos devis. Un devis reste modifiable tant qu’il est en brouillon.",
      en: "Prepare, send and follow up your quotations. A quotation can be edited while it is a draft.",
    },
    steps: [
      step(
        "Cliquez sur « Nouveau devis », choisissez le client, donnez un titre, la devise et le taux de taxe.",
        "Click “New quotation”, choose the customer, give a title, the currency and the tax rate.",
        "quotations.create",
      ),
      step(
        "Ajoutez chaque prestation avec « Ajouter une ligne » : description, quantité, prix unitaire. Les totaux se calculent seuls.",
        "Add each item with “Add line”: description, quantity, unit price. Totals are calculated for you.",
        "quotations.create",
      ),
      step(
        "Cliquez sur « Enregistrer le brouillon ». Le devis reçoit son numéro.",
        "Click “Save draft”. The quotation gets its number.",
        "quotations.create",
      ),
      step(
        "« Imprimer / PDF » permet de l’envoyer au client. Puis cliquez sur « Marquer comme envoyé » : le contenu est alors figé.",
        "“Print / PDF” lets you send it to the customer. Then click “Mark as sent”: the content is then locked.",
        "quotations.send",
      ),
      step(
        "Quand le client répond, enregistrez sa réponse avec « Enregistrer l’acceptation » ou « Enregistrer le refus ».",
        "When the customer answers, record it with “Record acceptance” or “Record decline”.",
        "quotations.approve",
      ),
      step(
        "Un devis accepté peut devenir une facture avec « Convertir en facture ».",
        "An accepted quotation can become an invoice with “Convert to invoice”.",
        "invoices.create",
      ),
      step(
        "Un devis accepté peut aussi lancer un chantier avec « Créer le projet ».",
        "An accepted quotation can also start the work with “Create project”.",
        "projects.create",
      ),
    ],
  },
  {
    id: "commercial",
    path: "/commercial",
    label: "nav.commercial",
    permission: "invoices.view",
    picture: true,
    intro: {
      fr: "Vos factures, paiements et reçus. Un reçu n’existe qu’une fois le paiement confirmé.",
      en: "Your invoices, payments and receipts. A receipt only exists once the payment is confirmed.",
    },
    steps: [
      step(
        "Pour facturer, cliquez sur « Nouvelle facture », choisissez le client, ajoutez les lignes, vérifiez le total puis cliquez sur « Émettre la facture ».",
        "To invoice, click “New invoice”, choose the customer, add the lines, check the total, then click “Issue invoice”.",
        "invoices.create",
      ),
      step(
        "Quand le client paie, cliquez sur « Enregistrer un paiement » : montant, mode de paiement et référence.",
        "When the customer pays, click “Record payment”: amount, payment method and reference.",
        "payments.record",
      ),
      step(
        "Après avoir vérifié que l’argent est bien arrivé, cliquez sur « Confirmer la réception du paiement ». Le reçu devient disponible.",
        "After checking that the money has arrived, click “Confirm payment received”. The receipt becomes available.",
        "payments.verify",
      ),
      step(
        "Une facture en retard ? Ouvrez-la et cliquez sur « Envoyer au client » : Operix prépare le rappel pour WhatsApp ou l’e-mail.",
        "An overdue invoice? Open it and click “Send to customer”: Operix prepares the reminder for WhatsApp or email.",
      ),
      step(
        "Une erreur sur une facture impayée ? Ouvrez-la, cliquez sur « Annuler la facture » et indiquez le motif. Les articles reviennent en stock.",
        "A mistake on an unpaid invoice? Open it, click “Cancel invoice” and give the reason. The goods return to stock.",
        "invoices.cancel",
      ),
      step(
        "« Imprimer / Enregistrer en PDF » imprime la facture ou le reçu. « Relevé de compte client » montre tout ce qu’un client doit.",
        "“Print / Save PDF” prints the invoice or receipt. “Customer statement” shows everything a customer owes.",
      ),
      step(
        "« Papeterie vierge » imprime des formulaires vides à remplir à la main ; aucune opération n’est créée.",
        "“Blank stationery” prints empty forms to fill in by hand; no transaction is created.",
      ),
      step(
        "« Paramètres entreprise » règle l’adresse, le logo, la couleur et les mentions imprimées.",
        "“Business settings” sets the address, logo, color and printed terms.",
        "settings.manage",
      ),
    ],
  },
  {
    id: "documents",
    path: "/documents",
    label: "nav.documents",
    permission: "documents.view",
    picture: true,
    intro: {
      fr: "Vos devis, factures et reçus aux couleurs de votre entreprise, en PDF officiel. Un document émis ne peut plus être modifié, seulement annulé.",
      en: "Your quotations, invoices and receipts in your company’s colors, as official PDFs. An issued document can no longer be changed, only voided.",
    },
    steps: [
      step(
        "Commencez par « Identité de l’entreprise » : logo, couleurs, nom, adresse, NIF et RCCM, puis « Enregistrer ».",
        "Start with “Company identity”: logo, colors, name, address, tax numbers, then “Save”.",
        "documents.brand.manage",
      ),
      step(
        "Dans « Bibliothèque de modèles », choisissez un style et cliquez sur « Personnaliser ». Modifiez-le section par section, puis « Publier ».",
        "In “Template library”, pick a style and click “Customize”. Change it section by section, then “Publish”.",
        "documents.templates.manage",
      ),
      step(
        "« Cachets et signatures » ajoute un cachet ou une signature et désigne les personnes autorisées à l’utiliser.",
        "“Stamps and signatures” adds a stamp or signature and names the people allowed to use it.",
        "documents.assets.manage",
      ),
      step(
        "Pour émettre, ouvrez « Émettre un document », choisissez le type et l’enregistrement, vérifiez l’aperçu puis cliquez sur « Émettre le document ».",
        "To issue, open “Issue a document”, choose the type and the record, check the preview, then click “Issue the document”.",
        "documents.issue",
      ),
      step(
        "Si le modèle a des lignes propres (chantier, surface…), remplissez-les dans « Lignes du document » avant d’émettre.",
        "If the template has lines of its own (site, surface…), fill them in under “Document lines” before issuing.",
        "documents.issue",
      ),
      step(
        "Dans « Documents émis », téléchargez le PDF, imprimez-le ou partagez un lien avec le client.",
        "In “Issued documents”, download the PDF, print it or share a link with the customer.",
      ),
      step(
        "Une erreur sur un document émis ? Annulez-le en indiquant le motif, puis émettez-en un nouveau.",
        "A mistake on an issued document? Void it with a reason, then issue a new one.",
        "documents.void",
      ),
    ],
  },
  {
    id: "projects",
    path: "/projects",
    label: "nav.projects",
    permission: "projects.view",
    picture: true,
    intro: {
      fr: "Suivez chaque chantier ou prestation, de son démarrage jusqu’à la fin.",
      en: "Follow each job or service from start to finish.",
    },
    steps: [
      step(
        "Cliquez sur « Nouveau projet », choisissez le client et, si possible, le devis accepté, puis enregistrez.",
        "Click “New project”, choose the customer and, if there is one, the accepted quotation, then save.",
        "projects.create",
      ),
      step(
        "Sur la page du projet, utilisez « Démarrer le projet », « Mettre en pause » ou « Marquer comme terminé ».",
        "On the project page, use “Start project”, “Put on hold” or “Mark complete”.",
        "projects.change_status",
      ),
      step(
        "Dans la partie « Tâches » du projet, « Nouvelle tâche » confie un travail à une personne.",
        "In the project’s “Tasks” part, “New task” gives a piece of work to someone.",
        "tasks.create",
      ),
    ],
  },
  {
    id: "tasks",
    path: "/tasks",
    label: "nav.tasks",
    permission: "tasks.view",
    picture: true,
    intro: {
      fr: "Le travail qui vous est confié, et celui de votre équipe si votre rôle le permet.",
      en: "The work assigned to you, and your team’s if your role allows it.",
    },
    steps: [
      step(
        "« Nouvelle tâche » confie un travail à une personne : choisissez le projet, la personne et l’échéance.",
        "“New task” gives a piece of work to someone: choose the project, the person and the due date.",
        "tasks.create",
      ),
      step(
        "« Mes tâches » montre ce qui vous est confié. Le filtre « Statut » affiche les tâches ouvertes ou terminées.",
        "“Assigned to me” shows what is assigned to you. The “Status” filter shows open or finished tasks.",
      ),
      step(
        "Changez le statut d’une tâche dans sa liste déroulante pour tenir l’équipe informée de l’avancement.",
        "Change a task’s status in its drop-down list to keep the team informed of progress.",
        "tasks.update",
      ),
      step(
        "Pour confier une tâche à quelqu’un, choisissez la personne dans « Attribuée à ».",
        "To give a task to someone, choose the person in “Assigned to”.",
        "tasks.assign",
      ),
    ],
  },
  {
    id: "my-attendance",
    path: "/my-attendance",
    label: "nav.myAttendance",
    permission: "attendance.view_own",
    picture: true,
    intro: {
      fr: "Vos propres jours et heures enregistrés. Personne d’autre ne voit cette page à votre place.",
      en: "Your own recorded days and hours. This page only shows your own data.",
    },
    steps: [
      step(
        "Le mois en cours s’affiche. Utilisez « Mois précédent » et « Mois suivant » pour changer de mois.",
        "The current month is shown. Use “Previous month” and “Next month” to change month.",
      ),
      step(
        "Chaque ligne indique l’arrivée, le départ, la durée et l’état (approuvé ou en attente).",
        "Each line shows arrival, departure, duration and status (approved or pending).",
      ),
      step(
        "Un jour manque ou semble faux ? Signalez-le à votre responsable : vous ne pouvez pas le corriger vous-même.",
        "A day is missing or looks wrong? Tell your manager: you cannot correct it yourself.",
      ),
    ],
  },
  {
    id: "my-payslips",
    path: "/my-payslips",
    label: "nav.myPayslips",
    permission: "payroll.view_own",
    picture: true,
    intro: {
      fr: "Les bulletins de paie que votre entreprise vous a remis. Vous ne voyez que les vôtres.",
      en: "The paystubs your company has issued to you. You only see your own.",
    },
    steps: [
      step(
        "Cliquez sur un mois pour ouvrir le bulletin : salaire brut, retenues et net à payer.",
        "Click a month to open the paystub: gross pay, deductions and net pay.",
      ),
      step(
        "« Imprimer ou enregistrer en PDF » vous permet de le garder ou de l’imprimer.",
        "“Print or save as PDF” lets you keep or print it.",
      ),
      step(
        "Un bulletin manque ? Il apparaît dès que le service RH le publie. Sinon, contactez les RH.",
        "A paystub is missing? It appears as soon as HR issues it. Otherwise, contact HR.",
      ),
    ],
  },
  {
    id: "payslips",
    path: "/payslips",
    label: "nav.payslips",
    permission: "payroll.view",
    picture: true,
    intro: {
      fr: "Les RH saisissent chaque bulletin terminé ; l’employé ne le voit qu’une fois publié.",
      en: "HR enters each finished paystub; the employee only sees it once it is issued.",
    },
    steps: [
      step(
        "Cliquez sur « Nouveau bulletin », choisissez l’employé et la période, puis ajoutez les gains et les retenues ligne par ligne.",
        "Click “New paystub”, choose the employee and the period, then add earnings and deductions line by line.",
        "payroll.process",
      ),
      step(
        "« Enregistrer le brouillon » : brut, retenues et net sont calculés à l’enregistrement. Le brouillon reste invisible pour l’employé.",
        "“Save draft”: gross, deductions and net are added up when you save. The draft stays hidden from the employee.",
        "payroll.process",
      ),
      step(
        "Vérifiez puis cliquez sur « Publier pour l’employé ». Il le voit aussitôt et le bulletin ne peut plus être modifié.",
        "Check it, then click “Issue to employee”. They see it straight away and it can no longer be edited.",
        "payroll.approve",
      ),
      step(
        "Une erreur après publication ? Retirez le bulletin en indiquant le motif, puis saisissez-en un nouveau.",
        "A mistake after issuing? Withdraw the paystub with a reason, then enter a new one.",
        "payroll.approve",
      ),
    ],
  },
  {
    id: "team",
    path: "/team",
    label: "nav.team",
    permission: "users.manage",
    picture: true,
    intro: {
      fr: "Invitez votre personnel, choisissez son rôle et ses établissements, et retirez l’accès à son départ.",
      en: "Invite staff, set their role and establishments, and remove access when someone leaves.",
    },
    steps: [
      step(
        "Cliquez sur « Inviter un membre », saisissez son e-mail, choisissez son rôle et ses établissements, puis « Envoyer l’invitation ».",
        "Click “Invite staff”, enter their email, choose their role and establishments, then “Send invitation”.",
      ),
      step(
        "La personne reçoit un e-mail pour créer son mot de passe. Tant qu’elle ne l’a pas fait, l’invitation reste dans « Invitations en attente ».",
        "They receive an email to create their password. Until then, the invitation stays under “Pending invitations”.",
      ),
      step(
        "Pour changer les rôles d’une personne, cliquez sur l’icône crayon de sa ligne (« Modifier l’accès »). Une personne peut avoir plusieurs rôles.",
        "To change someone’s roles, click the pencil icon on their line (“Change access”). A person can have several roles.",
      ),
      step(
        "Quand quelqu’un quitte l’entreprise, utilisez « Suspendre » sur sa ligne : la personne ne peut plus se connecter.",
        "When someone leaves the company, use “Suspend” on their line: they can no longer sign in.",
      ),
    ],
  },
  {
    id: "billing",
    path: "/billing",
    label: "nav.billing",
    permission: "billing.view",
    // No picture: it would show the payment instructions of a test setup, not GHT's real ones.
    picture: false,
    intro: {
      fr: "Votre offre, sa date de fin, vos factures d’abonnement et vos paiements à GHT.",
      en: "Your plan, its end date, your subscription invoices and your payments to GHT.",
    },
    steps: [
      step(
        "Consultez votre offre, ce qu’elle inclut et sa date de fin.",
        "Check your plan, what it includes and when it ends.",
      ),
      step(
        "Pour payer, suivez les « Instructions officielles de paiement GHT » (Orange Money, virement ou espèces).",
        "To pay, follow the “Official GHT payment instructions” (Orange Money, transfer or cash).",
      ),
      step(
        "Ensuite, « Soumettre la référence de paiement » et joignez le justificatif. GHT confirme le paiement après vérification.",
        "Then “Submit payment reference” and attach the evidence. GHT confirms the payment after checking it.",
        "billing.submit",
      ),
    ],
  },
  {
    id: "inventory",
    path: "/inventory",
    label: "nav.inventory",
    permission: "inventory.view",
    picture: true,
    intro: {
      fr: "Ce que vous avez en stock, ce que cela vaut et ce qu’il faut réapprovisionner.",
      en: "What you have in stock, what it is worth and what to restock.",
    },
    steps: [
      step(
        "Pour suivre un nouvel article, cliquez sur « Nouveau produit » : nom, code, unité, prix de vente, stock minimum et quantité actuelle.",
        "To track a new item, click “New product”: name, code, unit, selling price, minimum stock and current quantity.",
        "inventory.receive",
      ),
      step(
        "À l’arrivée de marchandises, cliquez sur « Entrée / sortie » et choisissez « Réception de marchandises ».",
        "When goods arrive, click “Stock in / out” and choose “Goods received”.",
        "inventory.receive",
      ),
      step(
        "Les factures déduisent le stock elles-mêmes. Pour un article utilisé sur un chantier, choisissez « Sortie pour un travail ».",
        "Invoices take goods out of stock themselves. For an item used on a job, choose “Taken out for work”.",
        "inventory.issue",
      ),
      step(
        "Après un comptage, choisissez « Inventaire (comptage) » et saisissez la quantité comptée : Operix enregistre l’écart.",
        "After counting, choose “Stock count” and enter the quantity you counted: Operix records the difference.",
        "inventory.adjust",
      ),
      step(
        "L’icône « Historique » montre chaque entrée et sortie d’un produit.",
        "The “History” icon shows everything that came in and went out for a product.",
      ),
    ],
  },
  {
    id: "suppliers",
    path: "/suppliers",
    label: "nav.suppliers",
    permission: "suppliers.view",
    picture: false,
    intro: {
      fr: "Les entreprises auprès desquelles vous achetez.",
      en: "The companies you buy from.",
    },
    steps: [
      step(
        "Cliquez sur « Nouveau fournisseur » et enregistrez son nom, son téléphone et ses conditions de paiement.",
        "Click “New supplier” and save their name, phone and payment terms.",
        "suppliers.manage",
      ),
      step(
        "Le fournisseur peut ensuite être choisi dans un bon de commande.",
        "The supplier can then be chosen in a purchase order.",
      ),
    ],
  },
  {
    id: "purchase-orders",
    path: "/purchase-orders",
    label: "nav.purchaseOrders",
    permission: "purchase_orders.view",
    picture: false,
    intro: {
      fr: "Ce que vous avez commandé à vos fournisseurs et ce qui est déjà arrivé.",
      en: "What you ordered from your suppliers and what has already arrived.",
    },
    steps: [
      step(
        "Cliquez sur « Nouveau bon de commande », choisissez le fournisseur et les produits, puis enregistrez.",
        "Click “New purchase order”, choose the supplier and the products, then save.",
        "purchase_orders.create",
      ),
      step(
        "« Imprimer / PDF » permet de l’envoyer au fournisseur. Puis cliquez sur « Marquer comme envoyé ».",
        "“Print / PDF” lets you send it to the supplier. Then click “Mark as sent”.",
        "purchase_orders.send",
      ),
      step(
        "À la livraison, cliquez sur « Réceptionner » et saisissez ce qui est réellement arrivé. Le stock est mis à jour.",
        "On delivery, click “Receive goods” and enter what really arrived. Stock is updated.",
        "purchase_orders.receive",
      ),
    ],
  },
  {
    id: "reports",
    path: "/reports",
    label: "nav.reports",
    permission: "reports.view",
    picture: false,
    intro: {
      fr: "Vos ventes, vos taxes et vos encaissements sur la période de votre choix.",
      en: "Your sales, tax and payments received over the period you choose.",
    },
    steps: [
      step(
        "Choisissez une période (« Ce mois », « Ce trimestre »…) ou deux dates, puis la devise.",
        "Choose a period (“This month”, “This quarter”…) or two dates, then the currency.",
      ),
      step(
        "« Taxes » donne la TVA facturée sur la période, utile pour votre déclaration.",
        "“Tax” gives the VAT invoiced over the period, useful for your return.",
      ),
      step(
        "« Exporter (CSV) » ouvre les chiffres dans Excel. « Imprimer / PDF » garde une copie du rapport.",
        "“Export (CSV)” opens the figures in Excel. “Print / PDF” keeps a copy of the report.",
      ),
    ],
  },
  {
    id: "platform",
    path: "/platform",
    label: "nav.platform",
    platform: true,
    picture: false,
    intro: {
      fr: "Réservé à l’équipe GHT : entreprises clientes, offres, paiements et suivi du système.",
      en: "For the GHT team only: client companies, plans, payments and system follow-up.",
    },
    steps: [
      step(
        "Les onglets du haut mènent à chaque partie : entreprises clientes, vérification des paiements, offres et tarifs, historique d’audit…",
        "The tabs at the top lead to each part: client companies, payment verification, plans and prices, audit history…",
      ),
      step(
        "Pour ouvrir une nouvelle entreprise, remplissez « Créer l’entreprise et inviter l’administrateur » : l’administrateur reçoit son invitation par e-mail.",
        "To open a new company, fill in “Create the company and invite the administrator”: the administrator receives an invitation by email.",
      ),
      step(
        "Un paiement n’est confirmé qu’après vérification des fonds par une autre personne que celle qui l’a saisi.",
        "A payment is only confirmed after someone other than the person who entered it has checked the funds.",
      ),
    ],
  },
  {
    id: "account",
    path: "/account",
    label: "nav.account",
    picture: true,
    intro: {
      fr: "Votre profil, votre langue et la sécurité de votre connexion.",
      en: "Your profile, language and sign-in security.",
    },
    steps: [
      step(
        "Changez la langue (français ou anglais) avec le sélecteur en haut à droite de chaque page.",
        "Change the language (French or English) with the selector at the top right of every page.",
      ),
      step(
        "Si vous avez plusieurs rôles, cliquez sur votre nom en haut de la page et choisissez le « Rôle actif ». Le menu s’adapte au rôle choisi.",
        "If you have several roles, click your name at the top of the page and choose the “Active role”. The menu adapts to it.",
      ),
      step(
        "Protégez votre compte avec la « Connexion en deux étapes (MFA) » : installez une application d’authentification, scannez le code QR puis saisissez le code à 6 chiffres.",
        "Protect your account with “Two-step sign-in (MFA)”: install an authenticator app, scan the QR code, then enter the 6-digit code.",
      ),
      step(
        "Mot de passe oublié ? Sur la page de connexion, cliquez sur « Mot de passe oublié ? » et suivez le lien reçu par e-mail.",
        "Forgot your password? On the sign-in page, click “Forgot your password?” and follow the link you receive by email.",
      ),
      step(
        "Pour quitter, cliquez sur l’icône de déconnexion à côté de votre nom, en bas du menu.",
        "To leave, click the sign-out icon next to your name, at the bottom of the menu.",
      ),
    ],
  },
];

const allowed = (session, permission) => !permission || session?.permissions?.includes(permission);

/** The topics this person can open, each with only the steps they may do. */
export function topicsFor(session) {
  const platform = session?.permissions?.some((p) => p.startsWith("platform.")) ?? false;
  return HELP_TOPICS.filter((topic) =>
    topic.platform ? platform : allowed(session, topic.permission),
  ).map((topic) => ({
    ...topic,
    steps: topic.steps.filter((s) => allowed(session, s.permission)),
  }));
}
