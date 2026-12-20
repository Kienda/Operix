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
