// French wording for the fixed English messages the API returns. Unknown
// messages are shown as received rather than hidden.
import { getLanguage } from "./i18n.js";

const fr = {
  "Operix cannot be reached. Check your connection and try again.":
    "Operix est injoignable. Vérifiez votre connexion et réessayez.",
  "Your session has ended. Sign in again.":
    "Votre session a expiré. Reconnectez-vous.",
  "Subscription is restricted; workspace access is read-only":
    "Abonnement restreint : l’espace de travail est en lecture seule.",
  "Subscription is read-only": "Abonnement en lecture seule.",
  "Workspace is suspended": "L’espace de travail est suspendu.",
  "Official instructions for this payment method are not configured":
    "GHT n’a pas encore configuré ce mode de paiement.",
  "GHT billing and official payment instructions have not been configured":
    "GHT n’a pas encore configuré la facturation ni les instructions de paiement.",
  "A valid payment reference is required":
    "Une référence de paiement valide est obligatoire.",
  "Customers may only submit Orange Money or bank payments":
    "Seuls les paiements Orange Money ou bancaires peuvent être soumis.",
  "Payment reference already recorded":
    "Cette référence de paiement est déjà enregistrée.",
  "Payment request ID already used":
    "Cette demande de paiement a déjà été envoyée. Rechargez la page.",
  "Payment exceeds the unreserved subscription invoice balance":
    "Le montant dépasse le solde restant de la facture d’abonnement.",
  "Subscription invoice is not open":
    "Cette facture d’abonnement n’est pas ouverte.",
  "Subscription invoice is no longer open":
    "Cette facture d’abonnement n’est plus ouverte.",
  "Subscription invoice not found": "Facture d’abonnement introuvable.",
  "Subscription payment not found": "Paiement d’abonnement introuvable.",
  "Evidence must be a file of at most 500 KB":
    "Le justificatif ne doit pas dépasser 500 Ko.",
  "Only PDF, PNG and JPEG evidence with matching content is accepted":
    "Seuls les fichiers PDF, PNG et JPEG valides sont acceptés.",
  "Maximum three evidence files per payment":
    "Trois justificatifs maximum par paiement.",
  "Evidence not found": "Justificatif introuvable.",
  "Evidence integrity check failed":
    "Le contrôle d’intégrité du justificatif a échoué.",
  "Payment evidence encryption is not configured":
    "Le chiffrement des justificatifs n’est pas configuré.",
  "Payment evidence is locked after the finance decision":
    "Les justificatifs sont verrouillés après la décision de la finance.",
  "Payment evidence is required before verification":
    "Un justificatif est obligatoire avant la vérification.",
  "Payment has already been decided": "Ce paiement a déjà été traité.",
  "Independent finance verification is required":
    "Une autre personne de la finance doit vérifier ce paiement.",
  "Cash remittance reference is required":
    "La référence de remise des espèces est obligatoire.",
  "An active GHT collection agent is required":
    "Un agent de collecte GHT actif est requis.",
  "The content does not fit on this paper size; choose a larger format":
    "Le contenu ne tient pas sur ce papier ; choisissez un format plus grand.",
  "A receipt exists only once the payment is verified":
    "Un reçu n’existe qu’une fois le paiement vérifié.",
  "An approval is required before using this stamp or signature":
    "Une approbation est nécessaire avant d’utiliser ce cachet ou cette signature.",
  "An official document already exists for this record; reprint it or void it":
    "Un document officiel existe déjà pour cet enregistrement ; réimprimez-le ou annulez-le.",
  "A revoked stamp or signature cannot be reactivated":
    "Un cachet ou une signature révoqué ne peut pas être réactivé.",
  "Another authorized person must approve this request":
    "Une autre personne autorisée doit approuver cette demande.",
  "Approval request not found":
    "Demande d’approbation introuvable.",
  "Approvals are not included in your plan":
    "Les approbations ne sont pas incluses dans votre forfait.",
  "Establishment identities are not included in your plan":
    "L’identité par établissement n’est pas incluse dans votre forfait.",
  "Establishment identity not found":
    "Identité d’établissement introuvable.",
  "Global template not found":
    "Modèle global introuvable.",
  "Image integrity check failed":
    "Le contrôle d’intégrité de l’image a échoué.",
  "Image not found":
    "Image introuvable.",
  "Invalid Document Studio entitlements":
    "Limites de documents personnalisés non valides.",
  "Invalid JPEG image":
    "Image JPEG non valide.",
  "Invalid PNG image":
    "Image PNG non valide.",
  "Invalid company identity":
    "Identité de l’entreprise non valide",
  "Invalid template layout":
    "Mise en page non valide",
  "Issued document integrity check failed":
    "Le contrôle d’intégrité du document a échoué.",
  "Issued document not found":
    "Document émis introuvable.",
  "Issued invoice not found":
    "Facture émise introuvable.",
  "No image uploaded yet":
    "Aucune image n’a encore été envoyée.",
  "No template is available for this document type":
    "Aucun modèle n’est disponible pour ce type de document.",
  "Not included in your plan":
    "Non inclus dans votre forfait",
  "Numbers already issued cannot be allocated again":
    "Les numéros déjà émis ne peuvent pas être réutilisés.",
  "Published template not found for this document type":
    "Aucun modèle publié pour ce type de document.",
  "Secure image storage is not configured":
    "Le stockage sécurisé des images n’est pas configuré.",
  "Select active members of the company":
    "Choisissez des membres actifs de l’entreprise.",
  "Select an uploaded logo":
    "Choisissez un logo déjà envoyé.",
  "Select one of your establishments":
    "Choisissez l’un de vos établissements.",
  "Send a PNG or JPEG image":
    "Envoyez une image PNG ou JPEG.",
  "Send the quotation first: drafts cannot be issued":
    "Envoyez d’abord le devis : un brouillon ne peut pas être émis.",
  "Stamp, signature or logo not found":
    "Cachet, signature ou logo introuvable.",
  "Template not found":
    "Modèle introuvable.",
  "Template version not found":
    "Version du modèle introuvable.",
  "The company name is required":
    "Le nom de l’entreprise est obligatoire.",
  "The file or request is too large":
    "Le fichier ou la demande est trop volumineux.",
  "The original template is no longer available":
    "Le modèle d’origine n’est plus disponible.",
  "The signatory must be an active member of the company":
    "Le signataire doit être un membre actif de l’entreprise.",
  "This document type is not included in your plan":
    "Ce type de document n’est pas inclus dans votre forfait.",
  "This identity was changed by someone else; reload it":
    "Cette identité a été modifiée par une autre personne ; rechargez la page.",
  "This image cannot be printed; export it again as PNG":
    "Cette image ne peut pas être imprimée ; exportez-la de nouveau en PNG.",
  "This item has been revoked":
    "Cet élément a été révoqué.",
  "This prefix is already used by another document type":
    "Ce préfixe est déjà utilisé par un autre type de document.",
  "This prefix is reserved by Operix":
    "Ce préfixe est réservé par Operix.",
  "This quotation has no itemized pricing":
    "Ce devis n’a pas de prix détaillés.",
  "This stamp or signature belongs to another establishment":
    "Ce cachet ou cette signature appartient à un autre établissement.",
  "This stamp or signature has no image":
    "Ce cachet ou cette signature n’a pas d’image.",
  "This stamp or signature is beyond the limit of your plan":
    "Ce cachet ou cette signature dépasse la limite de votre forfait.",
  "This stamp or signature is not allowed on this document type":
    "Ce cachet ou cette signature n’est pas autorisé sur ce type de document.",
  "This stamp or signature is not assigned to you":
    "Ce cachet ou cette signature ne vous est pas attribué.",
  "This template is beyond the limit of your plan":
    "Ce modèle dépasse la limite de votre forfait.",
  "This template was changed by someone else; reload it":
    "Ce modèle a été modifié par une autre personne ; rechargez la page.",
  "Use up to 8 letters or digits, with one optional suffix":
    "Utilisez 8 lettres ou chiffres au maximum, avec un suffixe facultatif.",
  "a custom size needs a width and a height":
    "indiquez la largeur et la hauteur",
  "an invoice always shows the company NIF and RCCM":
    "une facture affiche toujours le NIF et le RCCM",
  "at most two copies fit side by side":
    "deux exemplaires au maximum côte à côte",
  "each copy needs at least 80 × 70 mm":
    "chaque exemplaire demande au moins 80 × 70 mm",
  "keep at least 5 mm of print margin":
    "gardez au moins 5 mm de marge",
  "margins are too wide for this paper":
    "les marges sont trop larges pour ce papier",
  "Paystub not found":
    "Bulletin de paie introuvable.",
  "Only draft paystubs can be edited":
    "Seul un brouillon de bulletin peut être modifié.",
  "Only draft paystubs can be issued":
    "Seul un brouillon de bulletin peut être publié.",
  "Deductions cannot exceed earnings":
    "Les retenues ne peuvent pas dépasser les gains.",
  "Every pay line needs a description":
    "Chaque ligne de paie doit avoir un libellé.",
  "The pay period must end on or after its start":
    "La période de paie doit se terminer après son début.",
  "This person is not active staff in your access scope":
    "Cette personne ne fait pas partie du personnel actif de votre périmètre.",
  "This person already has a paystub for this pay period":
    "Cette personne a déjà un bulletin pour cette période de paie.",
  "GNF requires whole units":
    "Les montants en GNF doivent être des nombres entiers.",
  "Invalid credentials":
    "L’e-mail ou le mot de passe est incorrect.",
  "No organization access":
    "Ce compte n’a accès à aucune entreprise.",
  "Invalid refresh token":
    "Votre session a expiré. Reconnectez-vous.",
  "Role is not assigned":
    "Ce rôle ne vous est pas attribué.",
  "Session is no longer active":
    "Votre session a expiré. Reconnectez-vous.",
  "Invalid password":
    "Le mot de passe est incorrect.",
  "Current MFA code required":
    "Saisissez le code actuel de votre application d’authentification.",
  "Invalid or expired MFA enrollment":
    "Cette activation a expiré. Recommencez la connexion en deux étapes.",
  "Your role requires MFA; it cannot be turned off":
    "Votre rôle exige la connexion en deux étapes. Elle ne peut pas être désactivée.",
  "Invalid MFA code":
    "Ce code n’est pas valide. Vérifiez l’heure de votre téléphone et réessayez.",
  "Invalid or expired reset link":
    "Ce lien est invalide ou expiré. Demandez-en un nouveau.",
  "Role does not belong to this organization":
    "Ce rôle n’existe pas dans votre entreprise.",
  "This person already has access to the organization":
    "Cette personne a déjà accès à votre entreprise.",
  "This invitation is invalid, expired or already used":
    "Cette invitation est invalide, expirée ou déjà utilisée.",
  "Invitation has invalid organization references":
    "Cette invitation n’est plus valable. Demandez-en une nouvelle.",
  "This account is disabled":
    "Ce compte est désactivé.",
  "This invitation was already used":
    "Cette invitation a déjà été utilisée.",
  "Unknown document type":
    "Type de document inconnu.",
  "Only active stamps and signatures are assigned to people":
    "Seuls les cachets et signatures actifs peuvent être attribués à une personne.",
  "Use a standard 8-bit, non-interlaced PNG":
    "Utilisez une image PNG standard (8 bits, non entrelacée).",
  "Request ID already used":
    "Cette demande a déjà été envoyée. Rechargez la page.",
  "Invalid document lines":
    "Vérifiez les lignes du document.",
  "This template has no lines of its own":
    "Ce modèle ne contient pas de lignes.",
  "Each picture can only be used once":
    "Chaque image ne peut être utilisée qu’une fois.",
  "Standard template not found":
    "Modèle standard introuvable.",
  "Unknown plan or company":
    "Offre ou entreprise inconnue.",
  "Unknown timezone":
    "Fuseau horaire inconnu.",
  "Invalid timezone":
    "Fuseau horaire invalide.",
  "Insufficient permissions":
    "Votre rôle ne permet pas cette action.",
  "Nothing to change":
    "Aucune modification à enregistrer.",
  "Use roleIds or roleId":
    "Choisissez au moins un rôle.",
  "Invalid assigned roles":
    "Les rôles choisis ne sont pas valides.",
  "Transfer ownership before changing an owner role":
    "Désignez d’abord un autre propriétaire avant de modifier ce rôle.",
  "An owner cannot be suspended":
    "Un propriétaire ne peut pas être suspendu.",
  "Invitation not found":
    "Invitation introuvable.",
  "This invitation was already accepted":
    "Cette invitation a déjà été acceptée.",
  "Member not found":
    "Collègue introuvable.",
  "You cannot change your own access":
    "Vous ne pouvez pas modifier votre propre accès.",
  "Invalid billing duration":
    "La durée de facturation n’est pas valide.",
  "Guinea add-on rates require GNF":
    "Les tarifs des options doivent être en GNF.",
  "Explicit plan entitlements required":
    "Précisez les fonctions incluses dans l’offre.",
  "Additional modules must not duplicate included features":
    "Un module supplémentaire est déjà inclus dans l’offre.",
  "Invalid percentage discount":
    "La remise en pourcentage n’est pas valide.",
  "This role is not available in this organization":
    "Ce rôle n’est pas disponible dans votre entreprise.",
  "You cannot grant a role with more access than your own":
    "Vous ne pouvez pas attribuer un rôle ayant plus d’accès que le vôtre.",
  "Select at least one branch for this person":
    "Choisissez au moins un établissement pour cette personne.",
  "Invalid branch for this organization":
    "Cet établissement n’existe pas dans votre entreprise.",
  "Branch is outside your access scope":
    "Vous n’avez pas accès à cet établissement.",
  "Invalid subscription entitlements":
    "Les droits de l’abonnement ne sont pas valides.",
  "Sign in to request an upgrade":
    "Connectez-vous pour demander une évolution.",
  "Commercial inquiries are not configured":
    "Le formulaire n’est pas encore disponible. Contactez directement GHT.",
  "Inquiry request ID already used":
    "Cette demande a déjà été envoyée.",
  "Discount cannot exceed 100 percent":
    "La remise ne peut pas dépasser 100 %.",
  "Invalid support email":
    "L’e-mail d’assistance n’est pas valide.",
  "Inquiry not found":
    "Demande introuvable.",
  "Only an unpaid invoice without pending funds can be voided":
    "Seule une facture impayée, sans paiement en attente, peut être annulée.",
  "An activated subscription is required":
    "Un abonnement activé est nécessaire.",
  "Expiration must follow activation":
    "La date d’expiration doit suivre la date d’activation.",
  "Invalid model selection":
    "Le modèle choisi n’est pas valide.",
  "Invalid budget currency":
    "La devise du budget n’est pas valide.",
  "Official issuer company name is required":
    "Le nom officiel de la société émettrice est obligatoire.",
  "Invalid issuer branding":
    "L’identité de la société émettrice n’est pas valide.",
  "Invalid brand color":
    "La couleur n’est pas valide.",
  "Invalid official payment instructions":
    "Les instructions de paiement ne sont pas valides.",
  "Receipt not available":
    "Ce reçu n’est pas disponible.",
  "Receipt not yet available":
    "Ce reçu n’est pas encore disponible.",
  "Agent must be an active GHT member":
    "L’agent doit être un membre actif de GHT.",
  "Active agent registration required":
    "L’agent doit d’abord être enregistré.",
  "Collection receipt not found":
    "Reçu d’encaissement introuvable.",
  "Override must have a future expiry after its effective date":
    "La fin de l’exception doit être postérieure à son début.",
  "Override request ID already used":
    "Cette demande a déjà été envoyée. Rechargez la page.",
  "Override not found":
    "Exception introuvable.",
  "Unknown feature":
    "Fonction inconnue.",
  "Feature is not implemented and tested; global release is unavailable":
    "Cette fonction n’est pas encore prête et ne peut pas être activée.",
  "Subscription not found":
    "Abonnement introuvable.",
  "Lifecycle request ID already used":
    "Cette demande a déjà été envoyée. Rechargez la page.",
  "A trial is only available once before activation":
    "L’essai n’est possible qu’une seule fois, avant l’activation.",
  "Only an unexpired suspended subscription can be resumed":
    "Seul un abonnement suspendu et non expiré peut être réactivé.",
  "SMTP must be configured for controlled company onboarding":
    "Configurez d’abord l’envoi d’e-mails avant d’inscrire une entreprise.",
  "SMTP must be configured":
    "Configurez d’abord l’envoi d’e-mails.",
  "SMTP is not configured":
    "L’envoi d’e-mails n’est pas configuré.",
  "SMTP connectivity check failed":
    "Le serveur d’envoi d’e-mails ne répond pas.",
  "Email delivery is not configured":
    "L’envoi d’e-mails n’est pas configuré.",
  "Email could not be delivered; try again later":
    "L’e-mail n’a pas pu être envoyé. Réessayez plus tard.",
  "Onboarding request ID already used":
    "Cette inscription a déjà été envoyée. Rechargez la page.",
  "Company slug is already in use":
    "Cet identifiant d’entreprise est déjà utilisé.",
  "Select a configured active plan":
    "Choisissez une offre active et configurée.",
  "Managed company not found":
    "Entreprise introuvable.",
  "The company already has an active administrator":
    "L’entreprise a déjà un administrateur actif.",
  "This module cannot be changed through company activation":
    "Ce module ne peut pas être modifié ici.",
  "Module not found":
    "Module introuvable.",
  "GHT control-plane membership required":
    "Cette action est réservée à l’équipe GHT.",
  "GHT platform membership required":
    "Cette action est réservée à l’équipe GHT.",
  "Request ID already used for a different subscription invoice":
    "Cette demande a déjà été envoyée. Rechargez la page.",
  "Customer company not found":
    "Entreprise cliente introuvable.",
  "Customer company is suspended":
    "L’entreprise cliente est suspendue.",
  "Assign or resume a subscription first":
    "Attribuez ou réactivez d’abord un abonnement.",
  "An open subscription invoice already exists":
    "Une facture d’abonnement est déjà ouverte.",
  "An active, explicitly configured plan is required":
    "Une offre active et configurée est nécessaire.",
  "Additional modules must be implemented and globally available":
    "Les modules supplémentaires doivent être disponibles.",
  "Additional module is globally unavailable":
    "Ce module supplémentaire n’est pas disponible.",
  "Received agent cash cannot be erased by rejection; reconcile the collection or investigate it":
    "Des espèces déjà reçues par un agent ne peuvent pas être refusées. Rapprochez l’encaissement ou vérifiez-le.",
  "Company access is suspended":
    "L’accès de l’entreprise est suspendu.",
  "Subscription is no longer eligible for this invoice":
    "L’abonnement ne permet plus de régler cette facture.",
  "Verification would overpay the subscription invoice":
    "Ce paiement dépasserait le montant de la facture d’abonnement.",
  "Concurrent billing decision; retry the same payment":
    "Une autre personne traite ce paiement. Réessayez.",
  "Record subscription funds against a GHT subscription invoice":
    "Enregistrez ce paiement sur une facture d’abonnement GHT.",
  "Paid activation and renewal require independently verified subscription invoice payments":
    "L’activation nécessite un paiement confirmé de la facture d’abonnement.",
  "Activate the subscription before extending it":
    "Activez l’abonnement avant de le prolonger.",
  "Invalid history filter":
    "Le filtre de l’historique n’est pas valide.",
  "Concurrent operation; retry the same request":
    "Une autre personne modifie la même chose. Réessayez.",
  "Record data is too large":
    "Cette fiche contient trop d’informations.",
  "dueDate: must not be before startDate":
    "La date d’échéance ne peut pas précéder la date de début.",
  "You do not have permission to access this module":
    "Votre rôle ne donne pas accès à ce module.",
  "Reference is invalid or outside your access scope":
    "Un élément lié n’existe pas ou ne vous est pas accessible.",
  "Invalid record status":
    "Ce statut n’est pas valide.",
  "Record control fields cannot be supplied in JSON data":
    "Ces informations ne peuvent pas être modifiées ici.",
  "Command fields cannot be supplied when creating a record":
    "Ces informations ne peuvent pas être saisies à la création.",
  "Invalid pagination":
    "Cette page de résultats n’existe pas.",
  "Search is too long":
    "Votre recherche est trop longue.",
  "Invalid assignee":
    "Cette personne ne peut pas être choisie.",
  "Record not found":
    "Élément introuvable.",
  "This status cannot be set when creating the record":
    "Ce statut ne peut pas être choisi à la création.",
  "Numbers are assigned by Operix for this record type":
    "Operix attribue lui-même ce numéro.",
  "Customer record scope required":
    "Votre rôle ne donne pas accès à ces clients.",
  "Use the archive command":
    "Utilisez le bouton d’archivage.",
  "You can only update the status of your tasks":
    "Vous pouvez seulement changer le statut de vos tâches.",
  "You cannot set this task status":
    "Vous ne pouvez pas choisir ce statut.",
  "Protected state transition requires a domain command":
    "Ce statut change uniquement avec les boutons prévus.",
  "This status is not allowed for this record type":
    "Ce statut n’existe pas pour cet élément.",
  "Approved expense data is immutable":
    "Une dépense approuvée ne peut plus être modifiée.",
  "Sent purchase order data is immutable":
    "Un bon de commande envoyé ne peut plus être modifié.",
  "A task cannot move to another project":
    "Une tâche ne peut pas changer de projet.",
  "Ownership cannot be changed through generic PATCH":
    "Le responsable ne peut pas être modifié ici.",
  "Self scope cannot reassign records":
    "Votre rôle ne permet pas de réattribuer cet élément.",
  "Customer ownership cannot change":
    "Le client de cet élément ne peut pas changer.",
  "Finish or cancel the workflow before archiving":
    "Terminez ou annulez cet élément avant de l’archiver.",
  "Bearer token required":
    "Votre session a expiré. Reconnectez-vous.",
  "Invalid or expired access token":
    "Votre session a expiré. Reconnectez-vous.",
  "Invalid authentication context":
    "Votre session a expiré. Reconnectez-vous.",
  "User does not belong to this organization":
    "Vous n’avez pas accès à cette entreprise.",
  "User account is disabled":
    "Ce compte est désactivé.",
  "Active role has been revoked; select an assigned role":
    "Votre rôle actif a été retiré. Choisissez-en un autre.",
  "Invalid membership role":
    "Votre rôle n’est plus valide. Contactez votre administrateur.",
  "Your access to this organization is suspended":
    "Votre accès à cette entreprise est suspendu.",
  "Organization-wide scope required":
    "Cette action demande un accès à toute l’entreprise.",
  "User reference is outside this organization or branch":
    "Cette personne n’appartient pas à cet établissement.",
  "Sensitive employee fields require employees.view_sensitive":
    "Votre rôle ne donne pas accès à ces informations du personnel.",
  "No open shift found for this check-in":
    "Aucun service en cours pour ce pointage.",
  "Shift is not open for checkout":
    "Ce service n’est pas ouvert.",
  "Invalid shift check-in":
    "L’arrivée pointée n’est pas valide.",
  "Shift already checked out":
    "Le départ a déjà été pointé.",
  "Shift changed; reload before retrying":
    "Ce service a changé. Rechargez la page.",
  "No pending attendance record found":
    "Aucun pointage en attente.",
  "Month must use the YYYY-MM format":
    "Choisissez un mois valide.",
  "Tax rate must be between 0 and 100":
    "Le taux de taxe doit être compris entre 0 et 100.",
  "taxRate must be between 0 and 100":
    "Le taux de taxe doit être compris entre 0 et 100.",
  "Description is required":
    "La désignation est obligatoire.",
  "Discount exceeds line amount":
    "La remise dépasse le montant de la ligne.",
  "Invalid branding fields":
    "Les informations de l’entreprise ne sont pas valides.",
  "Edit the company identity in Document Studio":
    "Modifiez l’identité de l’entreprise dans « Documents personnalisés ».",
  "Invalid customer or branch":
    "Le client ou l’établissement n’est pas valide.",
  "Stock item must match the invoice branch, currency and unit":
    "Le produit doit avoir le même établissement, la même devise et la même unité que la facture.",
  "Invoice not found":
    "Facture introuvable.",
  "An invoice with a recorded payment cannot be cancelled":
    "Une facture avec un paiement enregistré ne peut pas être annulée.",
  "Void the official document before cancelling this invoice":
    "Annulez d’abord le document officiel lié à cette facture.",
  "Accepted quotation not found":
    "Devis accepté introuvable.",
  "Quotation has no itemized pricing":
    "Ce devis n’a pas de lignes chiffrées.",
  "Invalid historical quotation lines":
    "Les lignes de ce devis ne sont pas valides.",
  "Contract not found":
    "Contrat introuvable.",
  "Amount must be positive":
    "Le montant doit être supérieur à zéro.",
  "Unsupported posting currency":
    "Cette devise n’est pas prise en charge.",
  "Issued receipt not found":
    "Reçu introuvable.",
  "Subscription receipt not found":
    "Reçu d’abonnement introuvable.",
  "Public sharing is only available for business invoices and verified business-payment receipts":
    "Seuls les factures et les reçus de paiements confirmés peuvent être partagés.",
  "Select an active colleague in this company":
    "Choisissez un collègue actif de l’entreprise.",
  "Share not found":
    "Lien de partage introuvable.",
  "Shared document not found":
    "Ce document partagé n’existe plus.",
  "Select one supported currency":
    "Choisissez une seule devise.",
  "Customer not found":
    "Client introuvable.",
  "Unsupported template, language or print format":
    "Ce modèle, cette langue ou ce format n’est pas disponible.",
  "Expense not found":
    "Dépense introuvable.",
  "A different authorized user must approve this expense":
    "Une autre personne autorisée doit approuver cette dépense.",
  "Expense is not awaiting approval":
    "Cette dépense n’attend pas d’approbation.",
  "Customer and transaction must belong to the same branch":
    "Le client et l’opération doivent appartenir au même établissement.",
  "Payment not found":
    "Paiement introuvable.",
  "Verified payment not found":
    "Paiement confirmé introuvable.",
  "Duplicate invoice allocation":
    "La même facture est indiquée deux fois.",
  "Allocated amount exceeds payment amount":
    "Le montant réparti dépasse le paiement.",
  "Payment number already used for a different request":
    "Ce numéro de paiement est déjà utilisé. Rechargez la page.",
  "Invoice does not match customer, currency, branch or access scope":
    "La facture ne correspond pas à ce client, cette devise ou cet établissement.",
  "Payment is more than the invoice balance":
    "Le paiement dépasse le reste à payer.",
  "Payment cannot be verified":
    "Ce paiement ne peut pas être confirmé.",
  "Invalid invoice allocation":
    "La répartition du paiement n’est pas valide.",
  "Invoice balance requires reconciliation before posting":
    "Le solde de cette facture doit être vérifié avant toute opération.",
  "Payment would overpay invoice":
    "Ce paiement dépasserait le montant de la facture.",
  "The period must end after it starts":
    "La période doit se terminer après son début.",
  "A report covers at most one year":
    "Un rapport couvre un an au maximum.",
  "Purchase order not found":
    "Bon de commande introuvable.",
  "Purchase order requires unique planned item quantities":
    "Chaque produit commandé doit apparaître une seule fois, avec une quantité.",
  "Duplicate receiving item":
    "Le même produit est indiqué deux fois.",
  "Receiving key already used with different quantities":
    "Cette réception a déjà été envoyée. Rechargez la page.",
  "Send the purchase order before receiving":
    "Marquez d’abord le bon de commande comme envoyé.",
  "Purchase order receipt limit reached":
    "Ce bon de commande a atteint le nombre maximal de réceptions.",
  "Received quantity exceeds the purchase order":
    "La quantité reçue dépasse la commande.",
  "Inventory item not found":
    "Produit introuvable.",
  "Inventory requires an organization or branch scope":
    "Votre rôle ne donne pas accès au stock.",
  "Receive a purchase order through its dedicated receiving command":
    "Réceptionnez cette commande depuis le bon de commande.",
  "Unsupported movement":
    "Ce mouvement n’est pas possible.",
  "An adjustment requires a meaningful reason":
    "Expliquez l’écart, en 10 caractères au minimum.",
  "Stock reference belongs to another branch":
    "Ce document appartient à un autre établissement.",
  "Idempotency key already used for another movement":
    "Ce mouvement a déjà été envoyé. Rechargez la page.",
  "Legacy movements require reconciliation":
    "Le stock de ce produit doit être vérifié avant toute opération.",
  "Stock balance requires reconciliation before posting":
    "Le stock de ce produit doit être vérifié avant toute opération.",
  "Opening stock has already been established":
    "Le stock de départ a déjà été enregistré.",
  "Insufficient available inventory":
    "Le stock disponible est insuffisant.",
  "Lead not found":
    "Prospect introuvable.",
  "Qualify the lead before conversion":
    "Passez d’abord le prospect à l’étape « Prêt à acheter ».",
  "Purchase record not found":
    "Achat introuvable.",
  "A different authorized user must approve this request":
    "Une autre personne autorisée doit approuver cette demande.",
  "Purchase record is not in the required state":
    "Cet achat n’est plus à l’étape attendue. Rechargez la page.",
  "Project not found":
    "Projet introuvable.",
  "Project cannot be started from its current state":
    "Ce projet ne peut pas démarrer depuis son statut actuel.",
  "This project is on hold; resume it instead":
    "Ce projet est en pause. Reprenez-le.",
  "A reason is required to put a project on hold":
    "Indiquez pourquoi le projet est mis en pause.",
  "A reason is required to cancel a project":
    "Indiquez pourquoi le projet est annulé.",
  "Quotation total is too large":
    "Le total du devis est trop élevé.",
  "Customer is invalid or outside your access scope":
    "Ce client n’existe pas ou ne vous est pas accessible.",
  "The quotation must belong to the customer branch":
    "Le devis doit appartenir à l’établissement du client.",
  "Only draft quotations can be edited":
    "Seuls les devis en brouillon peuvent être modifiés.",
  "A quotation cannot move to another branch":
    "Un devis ne peut pas changer d’établissement.",
  "Quotation not found":
    "Devis introuvable.",
  "This quotation has expired; revise and resend it before accepting":
    "Ce devis a expiré. Mettez-le à jour et renvoyez-le avant de l’accepter.",
};

const translate = (text) => (Object.hasOwn(fr, text) ? fr[text] : text);
export const serverMessage = (message) => {
  if (getLanguage() !== "fr" || !message) return message;
  if (Object.hasOwn(fr, message)) return fr[message];
  const limit = /^Your plan includes (\d+) (custom templates|stamp|signature)/.exec(message);
  if (limit)
    return `Votre forfait comprend ${limit[1]} ${{ "custom templates": "modèle(s) personnalisé(s)", stamp: "cachet(s)", signature: "signature(s)" }[limit[2]]}.`;
  // "Known problem: detail" keeps its detail, translated when possible.
  const at = String(message).indexOf(": ");
  return at > 0 && Object.hasOwn(fr, message.slice(0, at))
    ? `${fr[message.slice(0, at)]} : ${translate(message.slice(at + 2))}`
    : message;
};
