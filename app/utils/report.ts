import { CONTACT_EMAIL } from "./contact";

export type ReportedContent = {
  // Ce que la personne regarde : « Tournoi « Coupe » », « Joueur « Marc » ».
  label: string;
  url: string;
};

// Lien qui ouvre un e-mail déjà rempli : il ne reste qu'à dire ce qui ne va pas.
export function buildReportMailLink(reportedContent: ReportedContent): string {
  const subject = `Signalement : ${reportedContent.label}`;
  const body = [
    "Bonjour,",
    "",
    `Je signale : ${reportedContent.label}`,
    reportedContent.url,
    "",
    "Ce qui pose problème :",
    "",
  ].join("\r\n");

  return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
