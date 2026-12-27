import { CONTACT_EMAIL } from "../utils/contact";
import { buildReportMailLink, type ReportedContent } from "../utils/report";

// « Signaler » ouvre la messagerie de la personne avec un e-mail déjà rempli.
export function useReport() {
  const toast = useToast();

  // Sans messagerie configurée, le navigateur ne fait rien et ne le dit pas :
  // l'adresse est donc toujours affichée.
  function report(reportedContent: ReportedContent): void {
    window.location.href = buildReportMailLink(reportedContent);
    toast.add({
      title: "Votre messagerie s'ouvre",
      description: `Si rien ne se passe, écrivez à ${CONTACT_EMAIL}.`,
      color: "neutral",
      icon: "i-lucide-mail",
      duration: 10000,
    });
  }

  return { report };
}
