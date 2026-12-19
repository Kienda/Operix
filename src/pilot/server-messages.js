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

export const serverMessage = (message) =>
  (getLanguage() === "fr" && Object.hasOwn(fr, message) && fr[message]) ||
  message;
